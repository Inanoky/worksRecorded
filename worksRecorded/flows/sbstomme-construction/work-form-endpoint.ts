import "server-only";
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { fromZonedTime } from "date-fns-tz";
import { z } from "zod";
import { rigaDate } from "@/flows/default-construction/lib/diary-intake";
import { prisma } from "@/lib/utils/db";
import {
  decryptMetaFlowRequest,
  encryptMetaFlowResponse,
  hasValidMetaSignature,
} from "@/lib/utils/whatsapp-helpers/meta/flow-crypto";
import {
  type ApprovedWorkerProject,
  approvedActor,
  listApprovedSbStommeWorkerProjects,
} from "./access";
import { summarizeDiaryChanges } from "./diary-change-display";
import { diaryChanges, readDiaryEditHistory } from "./diary-edit-history";
import {
  type DiaryReviewMetadata,
  diaryEntryRevision,
  diaryMetadata,
} from "./diary-record";
import { canChangeEntry } from "./permissions";
import {
  type WorkerLanguage,
  workerLanguage,
  workerText,
} from "./whatsapp-language";
import {
  buildWorkFormCatalog,
  checkWorkForm,
  shortenOptionText,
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
  lastReportEdit,
  type WorkerReport,
  workerReportMetadata,
  workerReportWhere,
  workFormEditValues,
} from "./work-form-report";
import {
  getSelectedWorkFormSession,
  getWorkFormConfig,
  readWorkFormToken,
  type SiteWorkFormSession,
  selectWorkFormProject,
  verifyWorkFormToken,
} from "./work-form-token";
import { readWorkQuantityReports } from "./work-quantity-budget";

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

function unavailable(
  language: WorkerLanguage,
  message: string,
  title = workerText(language, "unavailableTitle"),
) {
  return {
    screen: workFormScreens.unavailable,
    data: {
      message,
      title,
      close_label: workerText(language, "close"),
    },
  };
}

function invalidFlowToken(message: string) {
  return { status: 427, body: JSON.stringify({ error_msg: message }) };
}

type WorkFormSession = SiteWorkFormSession & { projectToken?: string };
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

function receipt(
  entry: DiaryReviewMetadata & { diaryNumber: number },
  session: WorkFormSession,
) {
  const language = workerLanguage(session.language);
  const edit = lastReportEdit(entry);
  const latest =
    session.edit && edit?.nonce === session.nonce && edit.changed !== false
      ? readDiaryEditHistory(entry).at(-1)
      : undefined;
  const changes = summarizeDiaryChanges(language, latest?.changes ?? []);
  const text = session.edit
    ? edit?.changed === false
      ? "noChanges"
      : "editSaved"
    : workerReportMetadata(entry).firstToday === true
      ? "firstToday"
      : "moreToday";
  return {
    screen: workFormScreens.saved,
    data: {
      project_token: session.projectToken ?? "",
      diary_number: String(entry.diaryNumber),
      title: workerText(language, session.edit ? "editedTitle" : "savedTitle"),
      message: workerText(language, text),
      number_label: workerText(language, "numberLabel"),
      close_label: workerText(language, "close"),
      changes,
      show_changes: Boolean(changes),
    },
  };
}

async function checkReportSession(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  checkReceipt: boolean,
) {
  const { organizationId, siteId, workerId } = session;
  const language = workerLanguage(session.language);
  const access = await approvedActor(
    tx,
    siteId,
    { kind: "worker", id: workerId },
    organizationId,
  );
  if (access?.actor.role !== "worker")
    return {
      reply: unavailable(language, workerText(language, "accessRevoked")),
    };

  if (session.edit) {
    const entry = await findWorkerReport(tx, session, { id: session.edit.id });
    if (!entry || !diaryMetadata(entry).form)
      return {
        reply: unavailable(language, workerText(language, "entryUnavailable")),
      };
    if (checkReceipt && lastReportEdit(entry)?.nonce === session.nonce)
      return { reply: receipt(entry, session) };
    if (!canChangeEntry(access.actor, { ...entry, siteId }, "edit"))
      return {
        reply: unavailable(
          language,
          approvedReportMessage(entry.diaryNumber, language),
          workerText(language, "entryApprovedTitle"),
        ),
      };
    if (diaryEntryRevision(entry) !== session.edit.revision)
      return {
        reply: unavailable(language, workerText(language, "entryChanged")),
      };
    return { entry };
  }

  if (checkReceipt) {
    const saved = await tx.sitediaryrecords.findFirst({
      where: submissionKey(session),
      select: { diaryNumber: true, evalMetadata: true },
    });
    if (saved) return { reply: receipt(saved, session) };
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

function renderProjectChoice(
  projects: ApprovedWorkerProject[],
  language: WorkerLanguage,
  error?: string,
) {
  const projectLabel = workerText(language, "projectLabel");
  return {
    screen: workFormScreens.project,
    data: {
      title: workerText(language, "chooseWorkProject"),
      project_label: projectLabel,
      continue_label: workerText(language, "continueToWork"),
      projects: projects.map(({ id, name }) => ({
        id,
        title: shortenOptionText(
          name.replace(/\s+/gu, " ").trim() || projectLabel,
          30,
        ),
      })),
      ...formFeedback(error),
    },
  };
}

function renderWorkForm(
  catalog: Parameters<typeof workFormData>[0],
  session: WorkFormSession,
  entry: WorkerReport | null,
  input?: unknown,
  errorText?: string,
) {
  const savedPhotos = entry?.Photos.length ?? 0;
  const { language } = catalog;
  return {
    screen: workFormScreens.work,
    data: {
      project_token: session.projectToken ?? "",
      ...workFormData(catalog, input),
      form_title: entry
        ? workerText(language, "editTitle", { number: entry.diaryNumber })
        : workerText(language, "formTitle"),
      saved_photos: workerText(language, "savedPhotos", { count: savedPhotos }),
      show_saved_photos: savedPhotos > 0,
      ...formFeedback(errorText),
    },
  };
}

function review(
  checked: CheckedReport,
  confirmation: string,
  session: WorkFormSession,
  entry: WorkerReport | null,
  errorText?: string,
) {
  const language = workerLanguage(session.language);
  const changes = entry
    ? summarizeDiaryChanges(
        language,
        diaryChanges(entry, {
          ...entry,
          ...submittedFields(checked.submission),
          photoCount: entry.Photos.length + checked.submission.photos.length,
        }),
      )
    : "";
  return {
    screen: workFormScreens.preview,
    data: {
      ...checked.preview,
      project_token: session.projectToken ?? "",
      confirmation,
      title: workerText(language, entry ? "editPreviewTitle" : "previewTitle"),
      instruction: workerText(language, "previewInstruction"),
      save_label: workerText(language, entry ? "saveEditButton" : "saveButton"),
      changes,
      show_changes: Boolean(changes),
      ...formFeedback(errorText),
    },
  };
}

async function loadWorkCatalog(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  positionId?: string,
) {
  const { siteId } = session;
  const [site, analytics, records] = await Promise.all([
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
    readWorkQuantityReports(tx, session, {
      excludingId: session.edit?.id,
      positionId,
    }),
  ]);
  return (
    site &&
    buildWorkFormCatalog({
      name: site.name,
      schema: site.sitediarysettings?.schema ?? null,
      siteDiaryRecordsMap: site.siteDiaryRecordsMap,
      analytics: analytics?.currentWeekProgress,
      language: workerLanguage(session.language),
      records,
    })
  );
}

function submittedFields(
  submission: WorkFormSubmission,
  existingDate?: Date | null,
) {
  return {
    Date:
      existingDate?.toISOString().slice(0, 10) === submission.date
        ? existingDate
        : new Date(`${submission.date}T00:00:00.000Z`),
    Works: submission.work,
    Location: submission.location,
    Amounts: submission.quantity,
    Units: submission.unit,
    TimeInvolved: submission.minutes / 60,
  };
}

async function submittedToday(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  now: Date,
) {
  const today = rigaDate(now);
  const next = new Date(`${today}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const tomorrow = next.toISOString().slice(0, 10);
  return tx.sitediaryrecords.findFirst({
    where: {
      ...workerReportWhere(session),
      createdAt: {
        gte: fromZonedTime(`${today}T00:00:00`, "Europe/Riga"),
        lt: fromZonedTime(`${tomorrow}T00:00:00`, "Europe/Riga"),
      },
    },
    select: { id: true },
  });
}

async function persistWorkReport(
  tx: Prisma.TransactionClient,
  session: WorkFormSession,
  entry: WorkerReport | null,
  submission: WorkFormSubmission,
  uploaded: StoredWorkFormPhoto[],
) {
  const key = submissionKey(session);
  const now = new Date();
  const fields = submittedFields(submission, entry?.Date);
  const position = {
    documentId: submission.documentId,
    positionId: submission.positionId,
  };
  const formMetadata = {
    ...position,
    quantityKind: submission.quantityKind,
    ...(submission.percentage === undefined
      ? {}
      : {
          percentage: {
            value: submission.percentage,
            quantity: submission.quantity,
          },
        }),
  };
  const photoUrls = uploaded.map(({ url }) => url);
  const photoAttachments = uploaded.map(({ url }) => ({
    siteId: key.siteId,
    organizationId: key.organizationId,
    workerId: key.workerId,
    Date: fields.Date,
    Location: submission.location,
    URL: url,
    fileUrl: url,
    mediaPurpose: "site_diary",
  }));

  if (!entry) {
    const firstToday = !(await submittedToday(tx, session, now));
    return tx.sitediaryrecords.create({
      data: {
        ...key,
        ...fields,
        createdAt: now,
        WorkersInvolved: 1,
        sbStommeApprovedAt: null,
        evalMetadata: { sbStommeWorkForm: { ...formMetadata, firstToday } },
        Photos: photoUrls,
        photoAttachments: { create: photoAttachments },
      },
      select: { diaryNumber: true, evalMetadata: true },
    });
  }

  const { management, stored } = diaryMetadata(entry);
  const rawManagement = stored.sbStommeManagement;
  const photos = [...entry.Photos, ...photoUrls];
  const changes = diaryChanges(entry, { ...entry, ...fields, Photos: photos });
  const savedAt = now.toISOString();
  if (
    entry.Date?.getTime() !== fields.Date.getTime() ||
    entry.Location !== submission.location
  ) {
    await tx.photos.updateMany({
      where: {
        diaryRecordId: entry.id,
        siteId: key.siteId,
        organizationId: key.organizationId,
      },
      data: { Date: fields.Date, Location: submission.location },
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
          ...workerReportMetadata(entry),
          ...formMetadata,
          percentage: formMetadata.percentage ?? null,
          lastEdit: {
            nonce: session.nonce,
            savedAt,
            changed: changes.length > 0,
          },
        },
        ...(changes.length
          ? {
              sbStommeEditHistory: [
                ...readDiaryEditHistory(entry),
                {
                  at: savedAt,
                  actor: { kind: "worker", id: key.workerId },
                  changes,
                },
              ],
            }
          : {}),
      },
      ...(uploaded.length
        ? {
            Photos: photos,
            photoAttachments: { create: photoAttachments },
          }
        : {}),
    },
    select: { diaryNumber: true, evalMetadata: true },
  });
}

async function storeConfirmedReport(args: {
  session: WorkFormSession;
  flowToken: string;
  checked: CheckedReport;
  entry: WorkerReport | null;
  confirmation: string;
  appSecret: string;
  input: unknown;
}) {
  const { session, flowToken, checked, entry, confirmation, appSecret, input } =
    args;
  const language = workerLanguage(session.language);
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
    return review(
      checked,
      confirmation,
      session,
      entry,
      workerText(language, "photosFailed"),
    );
  }

  try {
    const outcome = await prisma.$transaction(
      async (tx) => {
        const state = await checkReportSession(tx, session, true);
        if (state.reply) return { reply: state.reply, saved: false };

        const catalog = await loadWorkCatalog(
          tx,
          session,
          checked.submission.positionId,
        );
        const verified = catalog && checkWorkForm(catalog, input, state.entry);
        if (verified && !verified.submission) {
          return {
            reply: review(
              checked,
              confirmation,
              session,
              state.entry,
              verified.error,
            ),
            saved: false,
          };
        }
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
          return {
            reply: unavailable(language, workerText(language, "changedReport")),
            saved: false,
          };
        }

        if (state.entry && state.entry.Photos.length + uploaded.length > 10)
          return {
            reply: review(
              checked,
              confirmation,
              session,
              state.entry,
              workerText(language, "tooManyPhotos"),
            ),
            saved: false,
          };
        const report = await persistWorkReport(
          tx,
          session,
          state.entry,
          verified.submission,
          uploaded,
        );
        return { reply: receipt(report, session), saved: true };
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
    return review(
      checked,
      confirmation,
      session,
      entry,
      workerText(language, "saveFailed"),
    );
  }
}

async function exchangeWorkForm(payload: z.infer<typeof payloadSchema>) {
  if (payload.action === "ping") return { data: { status: "active" } };
  if (typeof payload.data?.error === "string") {
    return { data: { acknowledged: true } };
  }

  const flowToken = payload.flow_token;
  const config = getWorkFormConfig();
  if (!config) return { status: 503, body: "" };

  const opensProjectPicker =
    payload.action === "INIT" ||
    (payload.action === "BACK" &&
      (payload.screen === workFormScreens.project ||
        !payload.data?.project_token));
  const selectsProject =
    payload.action === "data_exchange" &&
    payload.screen === workFormScreens.project;
  const root = flowToken ? readWorkFormToken(flowToken, config) : null;
  if (!root || !flowToken) {
    const expired = flowToken ? verifyWorkFormToken(flowToken, config) : null;
    const language = workerLanguage(expired?.language);
    const message = workerText(
      language,
      expired?.edit ? "editExpired" : "startForm",
    );
    return opensProjectPicker
      ? invalidFlowToken(message)
      : unavailable(language, message);
  }
  const rootLanguage = workerLanguage(root.language);

  const isReviewConfirmation =
    payload.action === "data_exchange" &&
    payload.screen === workFormScreens.preview;
  const next = await prisma.$transaction(
    async (tx) => {
      let session: WorkFormSession | null;
      if (opensProjectPicker || selectsProject) {
        const projects = (
          await listApprovedSbStommeWorkerProjects(
            tx,
            root.organizationId,
            root.workerId,
          )
        ).filter(({ id }) => root.siteId === null || id === root.siteId);
        if (!projects.length) {
          const message = workerText(
            rootLanguage,
            root.siteId === null ? "noApprovedProjects" : "accessRevoked",
          );
          return opensProjectPicker
            ? invalidFlowToken(message)
            : unavailable(rootLanguage, message);
        }
        if (opensProjectPicker) {
          if (root.edit) {
            const state = await checkReportSession(tx, root, false);
            if (state.reply) return invalidFlowToken(state.reply.data.message);
          }
          return renderProjectChoice(projects, rootLanguage);
        }
        const project = projects.find(
          ({ id }) => id === payload.data?.project_id,
        );
        if (!project)
          return renderProjectChoice(
            projects,
            rootLanguage,
            workerText(rootLanguage, "projectNotApproved"),
          );
        session =
          root.siteId === null
            ? selectWorkFormProject(root, project, config)
            : root;
      } else {
        session = getSelectedWorkFormSession(
          root,
          payload.data?.project_token,
          config,
        );
      }
      if (!session)
        return unavailable(
          rootLanguage,
          workerText(rootLanguage, "projectNotApproved"),
        );
      const language = workerLanguage(session.language);
      const state = await checkReportSession(tx, session, isReviewConfirmation);
      if (state.reply) return state.reply;
      const catalog = await loadWorkCatalog(tx, session);
      if (!catalog) {
        return unavailable(language, workerText(language, "missingCatalog"));
      }

      if (selectsProject || payload.action === "BACK") {
        return renderWorkForm(
          catalog,
          session,
          state.entry,
          state.entry ? workFormEditValues(state.entry, catalog) : undefined,
        );
      }
      if (
        payload.action === "data_exchange" &&
        (payload.screen === workFormScreens.work || isReviewConfirmation)
      ) {
        const result = checkWorkForm(catalog, payload.data, state.entry);
        if (!result.submission) {
          if (isReviewConfirmation) return unavailable(language, result.error);
          return renderWorkForm(
            catalog,
            session,
            state.entry,
            payload.data,
            result.error,
          );
        }
        const confirmedFlowToken = session.projectToken ?? flowToken;
        const body = confirmationBody(confirmedFlowToken, result.submission);
        const exceedsPhotoLimit =
          state.entry &&
          state.entry.Photos.length + result.submission.photos.length > 10;
        if (!isReviewConfirmation) {
          return review(
            result,
            createHmac("sha256", config.appSecret).update(body).digest("hex"),
            session,
            state.entry,
            exceedsPhotoLimit
              ? workerText(language, "tooManyPhotos")
              : undefined,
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
          return unavailable(language, workerText(language, "changedReport"));
        }
        if (exceedsPhotoLimit)
          return review(
            result,
            confirmation,
            session,
            state.entry,
            workerText(language, "tooManyPhotos"),
          );
        return {
          save: {
            session,
            flowToken: confirmedFlowToken,
            checked: result,
            entry: state.entry,
            confirmation,
            appSecret: config.appSecret,
            input: payload.data,
          },
        };
      }
      return unavailable(language, workerText(language, "startForm"));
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
    if (payload.data.action === "INIT") return { status: 503, body: "" };
    const config = getWorkFormConfig();
    const token = payload.data.flow_token;
    const session = config && token ? verifyWorkFormToken(token, config) : null;
    const language = workerLanguage(session?.language);
    result = unavailable(language, workerText(language, "loadFailed"));
  }
  if ("status" in result && typeof result.status === "number") return result;
  return {
    status: 200,
    body: encryptMetaFlowResponse(
      result,
      decrypted.aesKeyBuffer,
      decrypted.initialVectorBuffer,
    ),
  };
}
