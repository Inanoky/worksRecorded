import "server-only";
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/utils/db";
import {
  decryptMetaFlowRequest,
  encryptMetaFlowResponse,
  hasValidMetaSignature,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import { approvedActor } from "./access";
import {
  buildWorkFormCatalog,
  checkWorkForm,
  type WorkFormSubmission,
  workFormData,
  workFormScreens,
} from "./work-form";
import {
  deleteWorkFormPhotos,
  type StoredWorkFormPhoto,
  uploadWorkFormPhotos,
} from "./work-form-photos";
import { getWorkFormConfig, readWorkFormToken } from "./work-form-token";

const envelopeSchema = z.object({
  encrypted_aes_key: z.string().min(1),
  encrypted_flow_data: z.string().min(1),
  initial_vector: z.string().min(1),
});

const payloadSchema = z.object({
  action: z.string(),
  screen: z.string().optional(),
  flow_token: z.string().optional(),
  data: z.record(z.unknown()).optional(),
});

function unavailable(message: string) {
  return { screen: workFormScreens.unavailable, data: { message } };
}

const accessRevoked =
  "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vadītāju.";
const changedReport = "Ievade ir mainījusies. Pārbaudiet ievadi vēlreiz.";
const saveFailed = "Atskaiti neizdevās saglabāt. Mēģiniet vēlreiz.";
const photosFailed =
  "Fotoattēlus neizdevās saglabāt. Mēģiniet vēlreiz vai pievienojiet tos no jauna.";

type WorkFormSession = NonNullable<ReturnType<typeof readWorkFormToken>>;
type CheckedReport = Extract<
  ReturnType<typeof checkWorkForm>,
  { submission: WorkFormSubmission }
>;

function submissionKey({
  nonce,
  siteId,
  organizationId,
  workerId,
}: WorkFormSession) {
  return { id: nonce, siteId, organizationId, workerId };
}

const receiptFields = { diaryNumber: true, Photos: true } as const;

function receipt(diaryNumber: number) {
  return {
    screen: workFormScreens.saved,
    data: { diary_number: String(diaryNumber) },
  };
}

function confirmationBody(
  flowToken: string,
  { photos, ...submission }: WorkFormSubmission,
) {
  return Buffer.from(
    JSON.stringify([
      "sbstomme-work-confirm",
      flowToken,
      submission,
      photos.map(({ media_id }) => media_id),
    ]),
  );
}

function review(
  checked: CheckedReport,
  confirmation: string,
  errorText?: string,
) {
  return {
    screen: workFormScreens.preview,
    data: {
      ...checked.preview,
      confirmation,
      ...(errorText ? { error_message: errorText } : {}),
    },
  };
}

async function loadWorkCatalog(tx: Prisma.TransactionClient, siteId: string) {
  const [site, analytics] = await Promise.all([
    tx.site.findUnique({
      where: { id: siteId },
      select: {
        name: true,
        siteDiaryRecordsMap: true,
        sitediarysettings: { select: { schema: true } },
      },
    }),
    tx.analytics.findUnique({
      where: { siteId },
      select: { currentWeekProgress: true },
    }),
  ]);
  return (
    site &&
    buildWorkFormCatalog({
      name: site.name,
      schema: site.sitediarysettings?.schema ?? null,
      siteDiaryRecordsMap: site.siteDiaryRecordsMap,
      analytics: analytics?.currentWeekProgress,
    })
  );
}

async function storeConfirmedReport(args: {
  session: WorkFormSession;
  flowToken: string;
  checked: CheckedReport;
  confirmation: string;
  appSecret: string;
  input: unknown;
}) {
  const { session, flowToken, checked, confirmation, appSecret, input } = args;
  const key = submissionKey(session);
  let uploaded: StoredWorkFormPhoto[];
  try {
    uploaded = await uploadWorkFormPhotos(
      checked.submission.photos,
      AbortSignal.timeout(8000),
    );
  } catch (error) {
    console.error("SB Stomme photo upload failed", {
      type: error instanceof Error ? error.name : "Unknown",
    });
    return review(checked, confirmation, photosFailed);
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const access = await approvedActor(
          tx,
          key.siteId,
          { kind: "worker", id: key.workerId },
          key.organizationId,
        );
        if (access?.actor.role !== "worker")
          return { reply: unavailable(accessRevoked), created: false };

        const saved = await tx.sitediaryrecords.findFirst({
          where: key,
          select: receiptFields,
        });
        if (saved) return { reply: receipt(saved.diaryNumber), created: false };

        const catalog = await loadWorkCatalog(tx, key.siteId);
        const verified = catalog && checkWorkForm(catalog, input);
        if (
          !catalog ||
          !verified ||
          !verified.submission ||
          !hasValidMetaSignature(
            confirmationBody(flowToken, verified.submission),
            `sha256=${confirmation}`,
            appSecret,
          )
        ) {
          return { reply: unavailable(changedReport), created: false };
        }

        const { submission } = verified;
        const date = new Date(`${submission.date}T00:00:00.000Z`);
        const { diaryNumber } = await tx.sitediaryrecords.create({
          data: {
            ...key,
            Date: date,
            Works: submission.work,
            Location: submission.location,
            Amounts: submission.quantity,
            Units: submission.unit,
            WorkersInvolved: 1,
            TimeInvolved: submission.minutes / 60,
            sbStommeApprovedAt: null,
            evalMetadata: {
              sbStommeWorkForm: {
                documentId: submission.documentId,
                positionId: submission.positionId,
                quantityKind: submission.quantityKind,
              },
            },
            Photos: uploaded.map(({ url }) => url),
            photoAttachments: {
              create: uploaded.map(({ url }) => ({
                siteId: key.siteId,
                organizationId: key.organizationId,
                workerId: key.workerId,
                Date: date,
                Location: submission.location,
                URL: url,
                fileUrl: url,
                mediaPurpose: "site_diary",
              })),
            },
          },
          select: { diaryNumber: true },
        });
        return { reply: receipt(diaryNumber), created: true };
      },
      { isolationLevel: "Serializable" },
    );

    if (!outcome.created) await deleteWorkFormPhotos(uploaded);
    return outcome.reply;
  } catch (error) {
    console.error("SB Stomme work report save failed", {
      type: error instanceof Error ? error.name : "Unknown",
    });
    try {
      const saved = await prisma.sitediaryrecords.findFirst({
        where: key,
        select: receiptFields,
      });
      await deleteWorkFormPhotos(
        uploaded.filter(({ url }) => !saved?.Photos.includes(url)),
      );
      if (saved) return receipt(saved.diaryNumber);
    } catch (lookupError) {
      console.error("SB Stomme work report lookup failed", {
        type: lookupError instanceof Error ? lookupError.name : "Unknown",
      });
    }
    return review(checked, confirmation, saveFailed);
  }
}

async function exchangeWorkForm(payload: z.infer<typeof payloadSchema>) {
  if (payload.action === "ping") return { data: { status: "active" } };
  if (typeof payload.data?.error === "string") {
    return { data: { acknowledged: true } };
  }

  const flowToken = payload.flow_token;
  const config = getWorkFormConfig();
  const session =
    config && flowToken ? readWorkFormToken(flowToken, config) : null;
  if (!session || !flowToken || !config)
    return unavailable(
      "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
    );

  const isReviewConfirmation =
    payload.action === "data_exchange" &&
    payload.screen === workFormScreens.preview;
  const next = await prisma.$transaction(
    async (tx) => {
      const { organizationId, siteId, workerId } = session;
      const access = await approvedActor(
        tx,
        siteId,
        { kind: "worker", id: workerId },
        organizationId,
      );
      if (access?.actor.role !== "worker") {
        return unavailable(accessRevoked);
      }
      if (isReviewConfirmation) {
        const saved = await tx.sitediaryrecords.findFirst({
          where: submissionKey(session),
          select: receiptFields,
        });
        if (saved) return receipt(saved.diaryNumber);
      }
      const catalog = await loadWorkCatalog(tx, siteId);
      if (!catalog) {
        return unavailable(
          "Pārbaudiet, vai projektam ir Forma 2 darbu pozīcijas un vietu saraksts (līdz 200 izvēlēm katrā).",
        );
      }

      if (payload.action === "INIT" || payload.action === "BACK") {
        return { screen: workFormScreens.work, data: workFormData(catalog) };
      }
      if (
        payload.action === "data_exchange" &&
        (payload.screen === workFormScreens.work || isReviewConfirmation)
      ) {
        const result = checkWorkForm(catalog, payload.data);
        if (!result.submission) {
          if (isReviewConfirmation) return unavailable(changedReport);
          return {
            screen: workFormScreens.work,
            data: {
              ...workFormData(catalog, payload.data),
              error_message: result.error,
            },
          };
        }
        const body = confirmationBody(flowToken, result.submission);
        if (!isReviewConfirmation) {
          return review(
            result,
            createHmac("sha256", config.appSecret).update(body).digest("hex"),
          );
        }
        const confirmation = payload.data?.confirmation;
        if (
          typeof confirmation !== "string" ||
          !hasValidMetaSignature(
            body,
            `sha256=${confirmation}`,
            config.appSecret,
          )
        ) {
          return unavailable(changedReport);
        }
        return {
          save: {
            session,
            flowToken,
            checked: result,
            confirmation,
            appSecret: config.appSecret,
            input: payload.data,
          },
        };
      }
      return unavailable(
        "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
      );
    },
    { isolationLevel: "RepeatableRead" },
  );
  return "save" in next && next.save ? storeConfirmedReport(next.save) : next;
}

export async function handleWorkFormEnvelope(
  body: Buffer,
  signature: string | null,
) {
  const appSecret = process.env.META_APP_SECRET?.trim();
  const privateKey = process.env.PRIVATE_KEY?.trim();
  if (!appSecret || !privateKey) return { status: 503, body: "" };
  if (body.length > 256 * 1024) return { status: 413, body: "" };
  if (!hasValidMetaSignature(body, signature, appSecret))
    return { status: 432, body: "" };

  let envelope: z.infer<typeof envelopeSchema>;
  try {
    envelope = envelopeSchema.parse(JSON.parse(body.toString("utf8")));
  } catch {
    return { status: 400, body: "" };
  }
  let decrypted: ReturnType<typeof decryptMetaFlowRequest>;
  try {
    decrypted = decryptMetaFlowRequest(
      envelope,
      Buffer.from(privateKey, "base64").toString("utf8"),
      process.env.PASSPHRASE || "",
    );
  } catch {
    return { status: 421, body: "" };
  }
  const payload = payloadSchema.safeParse(decrypted.decryptedBody);
  if (!payload.success) return { status: 400, body: "" };

  let result: Awaited<ReturnType<typeof exchangeWorkForm>>;
  try {
    result = await exchangeWorkForm(payload.data);
  } catch (error) {
    console.error("SB Stomme WhatsApp form request failed", {
      type: error instanceof Error ? error.name : "Unknown",
    });
    result = unavailable(
      "Formu nevar ielādēt. Rakstiet “Darbs”, lai mēģinātu vēlreiz.",
    );
  }
  return {
    status: 200,
    body: encryptMetaFlowResponse(
      result,
      decrypted.aesKeyBuffer,
      decrypted.initialVectorBuffer,
    ),
  };
}
