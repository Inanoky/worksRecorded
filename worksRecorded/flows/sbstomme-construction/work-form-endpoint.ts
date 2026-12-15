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
import { diaryEntryRevision, diaryMetadata } from "./diary-record";
import { canChangeEntry } from "./permissions";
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
import {
  approvedReportMessage,
  findWorkerReport,
  lastReportEditNonce,
  type WorkerReport,
  workFormEditValues,
} from "./work-form-report";
import {
  getWorkFormConfig,
  readWorkFormToken,
  verifyWorkFormToken,
} from "./work-form-token";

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
const tooManyPhotos = "Vienam ierakstam var pievienot līdz 10 fotoattēliem.";
const entryChanged =
  "Ieraksts ir mainījies. Atveriet to vēlreiz sadaļā “Mani ieraksti”. Jaunai atskaitei čatā rakstiet “Darbs”.";
const editExpired =
  "Labojuma laiks ir beidzies. Atveriet ierakstu vēlreiz sadaļā “Mani ieraksti”. Jaunai atskaitei čatā rakstiet “Darbs”.";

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

function receipt(diaryNumber: number) {
  return {
    screen: workFormScreens.saved,
    data: { diary_number: String(diaryNumber) },
  };
}

async function checkReportSession(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  checkReceipt: boolean,
) {
  const { organizationId, siteId, workerId } = session;
  const access = await approvedActor(
    tx,
    siteId,
    { kind: "worker", id: workerId },
    organizationId,
  );
  if (access?.actor.role !== "worker")
    return { reply: unavailable(accessRevoked) };

  if (session.edit) {
    const entry = await findWorkerReport(tx, session, { id: session.edit.id });
    if (!entry || !diaryMetadata(entry).form)
      return { reply: unavailable("Ieraksts nav pieejams.") };
    if (checkReceipt && lastReportEditNonce(entry) === session.nonce)
      return { reply: receipt(entry.diaryNumber) };
    if (!canChangeEntry(access.actor, { ...entry, siteId }, "edit"))
      return { reply: unavailable(approvedReportMessage(entry.diaryNumber)) };
    if (diaryEntryRevision(entry) !== session.edit.revision)
      return { reply: unavailable(entryChanged) };
    return { entry };
  }

  if (checkReceipt) {
    const saved = await tx.sitediaryrecords.findFirst({
      where: submissionKey(session),
      select: { diaryNumber: true },
    });
    if (saved) return { reply: receipt(saved.diaryNumber) };
  }
  return { entry: null };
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

function formFeedback(errorText?: string) {
  return { error_message: errorText ?? "", show_error: Boolean(errorText) };
}

function renderWorkForm(
  catalog: Parameters<typeof workFormData>[0],
  entry: WorkerReport | null,
  input?: unknown,
  errorText?: string,
) {
  const savedPhotos = entry?.Photos.length ?? 0;
  return {
    screen: workFormScreens.work,
    data: {
      ...workFormData(catalog, input),
      form_title: entry
        ? `Labot ierakstu Nr. ${entry.diaryNumber}`
        : "Darba ievade",
      saved_photos: `Jau pievienotie fotoattēli (${savedPhotos})`,
      show_saved_photos: savedPhotos > 0,
      ...formFeedback(errorText),
    },
  };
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
      ...formFeedback(errorText),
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

async function persistWorkReport(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  entry: WorkerReport | null,
  submission: WorkFormSubmission,
  uploaded: StoredWorkFormPhoto[],
) {
  const key = submissionKey(session);
  const date =
    entry?.Date?.toISOString().slice(0, 10) === submission.date
      ? entry.Date
      : new Date(`${submission.date}T00:00:00.000Z`);
  const fields = {
    Date: date,
    Works: submission.work,
    Location: submission.location,
    Amounts: submission.quantity,
    Units: submission.unit,
    TimeInvolved: submission.minutes / 60,
  };
  const position = {
    documentId: submission.documentId,
    positionId: submission.positionId,
  };
  const formMetadata = { ...position, quantityKind: submission.quantityKind };
  const photoUrls = uploaded.map(({ url }) => url);
  const photoAttachments = uploaded.map(({ url }) => ({
    siteId: key.siteId,
    organizationId: key.organizationId,
    workerId: key.workerId,
    Date: date,
    Location: submission.location,
    URL: url,
    fileUrl: url,
    mediaPurpose: "site_diary",
  }));

  if (!entry)
    return tx.sitediaryrecords.create({
      data: {
        ...key,
        ...fields,
        WorkersInvolved: 1,
        sbStommeApprovedAt: null,
        evalMetadata: { sbStommeWorkForm: formMetadata },
        Photos: photoUrls,
        photoAttachments: { create: photoAttachments },
      },
      select: { diaryNumber: true },
    });

  const { management, stored } = diaryMetadata(entry);
  const rawManagement = stored.sbStommeManagement;
  if (
    entry.Date?.getTime() !== date.getTime() ||
    entry.Location !== submission.location
  ) {
    await tx.photos.updateMany({
      where: {
        diaryRecordId: entry.id,
        siteId: key.siteId,
        organizationId: key.organizationId,
      },
      data: { Date: date, Location: submission.location },
    });
  }
  return tx.sitediaryrecords.update({
    where: { ...key, id: entry.id, archivedAt: null, sbStommeApprovedAt: null },
    data: {
      ...fields,
      evalMetadata: {
        ...stored,
        ...(management?.position !== undefined &&
        rawManagement &&
        typeof rawManagement === "object" &&
        !Array.isArray(rawManagement)
          ? { sbStommeManagement: { ...rawManagement, position } }
          : {}),
        sbStommeWorkForm: {
          ...formMetadata,
          lastEdit: { nonce: session.nonce, savedAt: new Date().toISOString() },
        },
      },
      ...(uploaded.length
        ? {
            Photos: [...entry.Photos, ...photoUrls],
            photoAttachments: { create: photoAttachments },
          }
        : {}),
    },
    select: { diaryNumber: true },
  });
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
        const state = await checkReportSession(tx, session, true);
        if (state.reply) return { reply: state.reply, saved: false };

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
          return { reply: unavailable(changedReport), saved: false };
        }

        if (state.entry && state.entry.Photos.length + uploaded.length > 10)
          return {
            reply: review(checked, confirmation, tooManyPhotos),
            saved: false,
          };
        const { diaryNumber } = await persistWorkReport(
          tx,
          session,
          state.entry,
          verified.submission,
          uploaded,
        );
        return { reply: receipt(diaryNumber), saved: true };
      },
      { isolationLevel: "Serializable" },
    );

    if (!outcome.saved && uploaded.length) await deleteWorkFormPhotos(uploaded);
    return outcome.reply;
  } catch (error) {
    console.error("SB Stomme work report save failed", {
      type: error instanceof Error ? error.name : "Unknown",
    });
    try {
      if (uploaded.length) {
        const saved = await prisma.sitediaryrecords.findFirst({
          where: { ...key, id: session.edit?.id ?? key.id },
          select: { Photos: true },
        });
        await deleteWorkFormPhotos(
          uploaded.filter(({ url }) => !saved?.Photos.includes(url)),
        );
      }
      const state = await prisma.$transaction(
        (tx) => checkReportSession(tx, session, true),
        { isolationLevel: "RepeatableRead" },
      );
      if (state.reply) return state.reply;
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
  if (!session || !flowToken || !config) {
    const expired =
      flowToken && config ? verifyWorkFormToken(flowToken, config) : null;
    return unavailable(
      expired?.edit
        ? editExpired
        : "Atveriet jaunu formu WhatsApp sarunā ar komandu “Darbs”.",
    );
  }

  const isReviewConfirmation =
    payload.action === "data_exchange" &&
    payload.screen === workFormScreens.preview;
  const next = await prisma.$transaction(
    async (tx) => {
      const state = await checkReportSession(tx, session, isReviewConfirmation);
      if (state.reply) return state.reply;
      const catalog = await loadWorkCatalog(tx, session.siteId);
      if (!catalog) {
        return unavailable(
          "Pārbaudiet, vai projektam ir Forma 2 darbu pozīcijas un vietu saraksts (līdz 200 izvēlēm katrā).",
        );
      }

      if (payload.action === "INIT" || payload.action === "BACK") {
        return renderWorkForm(
          catalog,
          state.entry,
          state.entry ? workFormEditValues(state.entry, catalog) : undefined,
        );
      }
      if (
        payload.action === "data_exchange" &&
        (payload.screen === workFormScreens.work || isReviewConfirmation)
      ) {
        const result = checkWorkForm(catalog, payload.data);
        if (!result.submission) {
          if (isReviewConfirmation) return unavailable(changedReport);
          return renderWorkForm(
            catalog,
            state.entry,
            payload.data,
            result.error,
          );
        }
        const body = confirmationBody(flowToken, result.submission);
        const exceedsPhotoLimit =
          state.entry &&
          state.entry.Photos.length + result.submission.photos.length > 10;
        if (!isReviewConfirmation) {
          return review(
            result,
            createHmac("sha256", config.appSecret).update(body).digest("hex"),
            exceedsPhotoLimit ? tooManyPhotos : undefined,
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
        if (exceedsPhotoLimit)
          return review(result, confirmation, tooManyPhotos);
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
