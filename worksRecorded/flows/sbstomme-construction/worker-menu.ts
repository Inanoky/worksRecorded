import "server-only";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { prisma } from "@/lib/utils/db";
import { sendMetaGraphMessage } from "@/lib/utils/whatsapp-helpers/meta/sender";
import { getMetaReplyContext } from "@/lib/utils/whatsapp-helpers/shared/sender";
import type { SbStommeWorkerProject, Principal } from "./access";
import { managerToolsConfig } from "./tool-inventory/manager-tools";
import { darbinieksInvitation, isSbStommeSession } from "./darbinieks-session";
import { deviationText } from "./deviation-copy";
import { getDeviationFormConfig } from "./deviation-form-config";
import { inspectionText } from "./inspection-copy";
import {
  getInspectionFormConfig,
  issueInspectionSession,
} from "./inspection-session";
import { summarizeDiaryChanges } from "./diary-change-display";
import { readDiaryEditHistory } from "./diary-edit-history";
import { diaryEntryRevision, diaryWorkTimeRange } from "./diary-record";
import { canChangeEntry } from "./permissions";
import { type WorkerLanguage, workerText } from "./whatsapp-language";
import {
  approvedReportMessage,
  findWorkerReport,
  workerReportEditedAt,
} from "./work-form-report";
import {
  getSelectedWorkFormSession,
  getWorkFormConfig,
  issueWorkFormToken,
  verifyWorkFormToken,
} from "./work-form-token";
import {
  type WorkerMenuAction,
  workerMenuReplies,
  workerRecordReplyId,
} from "./worker-menu-actions";
import {
  dateLabel,
  listWorkerReports,
  type MenuScope,
  pageSize,
  reportScope,
  shorten,
  status,
  workTitle,
} from "./worker-report-menu";

function replies(language: WorkerLanguage) {
  return {
    menu: {
      id: workerMenuReplies.menu.id,
      title: workerText(language, "menu"),
    },
    new: {
      id: workerMenuReplies.new.id,
      title: workerText(language, "submitWork"),
    },
    list: {
      id: workerMenuReplies.list.id,
      title: workerText(language, "myReports"),
    },
  };
}

async function sendInteractive(
  recipient: string,
  interactive: Record<string, unknown>,
) {
  const context = getMetaReplyContext();
  if (!context) throw new Error("Missing Meta reply context");
  await sendMetaGraphMessage({
    businessPhoneNumberId: context.businessPhoneNumberId,
    recipient,
    body: { recipient_type: "individual", type: "interactive", interactive },
  });
}

function sendButtons(
  recipient: string,
  text: string,
  replies: ReadonlyArray<{ id: string; title: string }>,
) {
  return sendInteractive(recipient, {
    type: "button",
    body: { text },
    action: { buttons: replies.map((reply) => ({ type: "reply", reply })) },
  });
}

export async function sendDarbinieksMenu(
  recipient: string,
  scope: Parameters<typeof darbinieksInvitation>[0],
  text?: string,
) {
  const invitation = darbinieksInvitation(scope, text);
  if (!invitation) return false;
  await sendInteractive(recipient, invitation);
  return true;
}

export function sendWorkerMenu(
  recipient: string,
  organizationId: string,
  language: WorkerLanguage,
  text = workerText(language, "chooseAction"),
  canInspect = false,
) {
  const buttons = replies(language);
  if (organizationId === SB_STOMME_ORGANIZATION_ID)
    return sendButtons(recipient, text, [buttons.new, buttons.list]);
  const choices = [
    buttons.new,
    buttons.list,
    ...(getDeviationFormConfig()
      ? [
          {
            id: workerMenuReplies.deviation.id,
            title: deviationText(language, "title"),
          },
        ]
      : []),
    ...(canInspect
      ? [
          {
            id: workerMenuReplies.inspection.id,
            title: inspectionText(language, "title"),
          },
        ]
      : []),
  ];
  if (choices.length <= 3) return sendButtons(recipient, text, choices);
  return sendInteractive(recipient, {
    type: "list",
    body: { text },
    action: {
      button: buttons.menu.title,
      sections: [{ title: buttons.menu.title, rows: choices }],
    },
  });
}

export function sendInspectionForm(
  recipient: string,
  scope: {
    principal: Principal;
    organizationId: string;
    language: WorkerLanguage;
    siteId: string | null;
  },
) {
  const config = getInspectionFormConfig();
  if (!config) return;
  return sendInteractive(recipient, {
    type: "flow",
    body: { text: inspectionText(scope.language, "invite") },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_id: config.flowId,
        flow_token: issueInspectionSession(scope, config),
        flow_cta: inspectionText(scope.language, "start"),
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
}

export function sendManagerInspectionMenu(recipient: string, text: string) {
  return sendButtons(recipient, text, [{
    id: workerMenuReplies.inspection.id,
    title: inspectionText("lv", "title"),
  }]);
}

export async function sendManagerTools(recipient: string, organizationId: string, siteId: string, userId: string) {
  const config = managerToolsConfig();
  if (!config) return false;
  await sendInteractive(recipient, {
    type: "flow",
    body: { text: "*SB STOMME*\n\nInstrumenti" },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_id: config.flowId,
        flow_token: issueWorkFormToken({ organizationId, workerId: userId, siteId }, config),
        flow_cta: "Atvērt instrumentus",
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
  return true;
}

function sendWorkForm(
  recipient: string,
  scope: MenuScope,
  edit?: { id: string; revision: string; project: SbStommeWorkerProject },
) {
  const config = getWorkFormConfig();
  const project =
    edit?.project ?? (scope.projects.length === 1 ? scope.projects[0] : null);
  const language = project?.language ?? scope.language;
  if (!config) {
    return sendButtons(recipient, workerText(language, "formUnavailable"), [
      replies(language).menu,
    ]);
  }
  const worker = {
    organizationId: scope.organizationId,
    workerId: scope.workerId,
    language,
  };
  const session = project
    ? {
        ...worker,
        siteId: project.id,
        edit: edit && { id: edit.id, revision: edit.revision },
      }
    : { ...worker, siteId: null };
  return sendInteractive(recipient, {
    type: "flow",
    body: {
      text: workerText(language, edit ? "editInvite" : "formInvite"),
    },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_id: config.flowId,
        flow_token: issueWorkFormToken(session, config),
        flow_cta: workerText(language, edit ? "openEdit" : "openForm"),
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
}

function sendDeviationForm(recipient: string, scope: MenuScope) {
  const { language, organizationId, workerId } = scope;
  const config = getDeviationFormConfig();
  if (!config)
    return sendWorkerMenu(
      recipient,
      organizationId,
      language,
      workerText(language, "formUnavailable"),
    );
  return sendInteractive(recipient, {
    type: "flow",
    body: { text: deviationText(language, "invite") },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_id: config.flowId,
        flow_token: issueWorkFormToken(
          { organizationId, workerId, language, siteId: null },
          config,
        ),
        flow_cta: deviationText(language, "open"),
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
}

async function sendReportList(
  recipient: string,
  scope: MenuScope,
  before?: number,
) {
  const { language } = scope;
  const buttons = replies(language);
  const entries = await listWorkerReports(scope, before);
  if (!entries.length) {
    return sendButtons(
      recipient,
      workerText(language, before ? "noOlderReports" : "noReports"),
      [before ? buttons.list : buttons.new, buttons.menu],
    );
  }
  const page = entries.slice(0, pageSize);
  const rows: { id: string; title: string; description?: string }[] = page.map(
    (entry) => {
      const date = dateLabel(language, entry.Date);
      const state = status(language, entry.sbStommeApprovedAt);
      const edited = workerReportEditedAt(entry)
        ? ` · ${workerText(language, "edited")}`
        : "";
      const projectName =
        scope.projects.length > 1
          ? scope.projects.find(({ id }) => id === entry.siteId)?.name
          : undefined;
      const project = projectName ? ` · ${shorten(projectName, 18)}` : "";
      const work = workTitle(
        language,
        entry.Works,
        72 - date.length - state.length - edited.length - project.length - 6,
      );
      return {
        id: workerRecordReplyId("view", entry.diaryNumber),
        title: workerText(language, "reportNumber", {
          number: entry.diaryNumber,
        }),
        description: `${date}${project} · ${work} · ${state}${edited}`,
      };
    },
  );
  if (entries.length > pageSize) {
    rows.push({
      id: workerRecordReplyId("before", page[page.length - 1].diaryNumber),
      title: workerText(language, "olderReports"),
    });
  }
  rows.push(buttons.menu);
  return sendInteractive(recipient, {
    type: "list",
    body: { text: workerText(language, "chooseReport") },
    action: {
      button: buttons.list.title,
      sections: [{ title: buttons.list.title, rows }],
    },
  });
}

async function sendReportDetails(
  recipient: string,
  scope: MenuScope,
  kind: "view" | "edit",
  diaryNumber: number,
) {
  const { language } = scope;
  const buttons = replies(language);
  const entry = await findWorkerReport(prisma, reportScope(scope), {
    diaryNumber,
  });
  const project = entry && scope.projects.find(({ id }) => id === entry.siteId);
  const navigation = [buttons.list, buttons.menu];
  const editRecovery = [buttons.new, ...navigation];
  if (!entry || !project)
    return sendButtons(
      recipient,
      workerText(language, "entryUnavailable"),
      kind === "edit" ? editRecovery : navigation,
    );
  const mayEdit = canChangeEntry(
    { role: "worker", workerId: scope.workerId, siteId: project.id },
    { ...entry, siteId: project.id },
    "edit",
  );
  if (kind === "edit") {
    if (!mayEdit)
      return sendButtons(
        recipient,
        approvedReportMessage(diaryNumber, language),
        editRecovery,
      );
    return sendWorkForm(recipient, scope, {
      id: entry.id,
      revision: diaryEntryRevision(entry),
      project,
    });
  }
  const latestEdit = readDiaryEditHistory(entry).at(-1);
  const editedAt = workerReportEditedAt(entry);
  const timeRange = diaryWorkTimeRange(entry);
  const details = [
    `${workerText(language, "reportNumber", { number: diaryNumber })} · ${dateLabel(language, entry.Date)}`,
    workerText(language, mayEdit ? "awaitingApproval" : "entryApproved"),
    ...(scope.projects.length > 1 ? [project.name] : []),
    workTitle(language, entry.Works, 650),
    ...(timeRange
      ? [
          `${workerText(language, "changeTimeRange")}: ${timeRange.start}–${timeRange.end}`,
        ]
      : []),
    ...(entry.Comments?.trim()
      ? [`${workerText(language, "commentsLabel")}: ${shorten(entry.Comments, 250)}`]
      : []),
    ...(editedAt
      ? [
          `${workerText(language, "edited")} · ${dateLabel(language, new Date(editedAt))}`,
        ]
      : []),
    ...(latestEdit
      ? [summarizeDiaryChanges(language, latestEdit.changes)]
      : []),
  ];
  return sendButtons(recipient, shorten(details.join("\n"), 1024), [
    ...(mayEdit
      ? [
          {
            id: workerRecordReplyId("edit", diaryNumber),
            title: workerText(language, "edit"),
          },
        ]
      : []),
    ...navigation,
  ]);
}

export async function handleWorkerMenuAction(
  recipient: string,
  scope: MenuScope,
  action: Exclude<WorkerMenuAction, { kind: "reportComplete" }>,
) {
  const { language } = scope;
  if (isSbStommeSession(scope) && (action.kind === "inspection" || action.kind === "deviation"))
    return sendWorkerMenu(recipient, scope.organizationId, language);
  switch (action.kind) {
    case "managerTools":
      return;
    case "menu":
      return sendWorkerMenu(
        recipient,
        scope.organizationId,
        language,
        action.showAccess
          ? `${workerText(language, "accessApproved")} ${workerText(language, "chooseAction")}`
          : undefined,
        scope.canInspect,
      );
    case "new":
      return sendWorkForm(recipient, scope);
    case "inspection":
      return scope.canInspect
        ? sendInspectionForm(recipient, {
            principal: { kind: "worker", id: scope.workerId },
            organizationId: scope.organizationId,
            language,
            siteId: null,
          })
        : sendWorkerMenu(
            recipient,
            scope.organizationId,
            language,
            inspectionText(language, "unavailable"),
          );
    case "deviation":
      return sendDeviationForm(recipient, scope);
    case "list":
      return sendReportList(recipient, scope);
    case "before":
      return sendReportList(recipient, scope, action.diaryNumber);
    case "view":
    case "edit":
      return sendReportDetails(
        recipient,
        scope,
        action.kind,
        action.diaryNumber,
      );
    case "complete": {
      const config = getWorkFormConfig();
      const root = config && verifyWorkFormToken(action.flowToken, config);
      const session =
        config &&
        root &&
        getSelectedWorkFormSession(root, action.projectToken, config);
      const project =
        session && scope.projects.find(({ id }) => id === session.siteId);
      if (
        !session ||
        !project ||
        session.organizationId !== scope.organizationId ||
        session.workerId !== scope.workerId
      )
        return;
      const entry = await findWorkerReport(
        prisma,
        {
          organizationId: scope.organizationId,
          workerId: scope.workerId,
          siteId: session.siteId,
        },
        {
          diaryNumber: action.diaryNumber,
        },
      );
      if (entry?.id !== (session.edit?.id ?? session.nonce)) return;
      const replyLanguage = session.edit ? language : project.language;
      const text = workerText(
        replyLanguage,
        session.edit ? "editedTitle" : "workSubmitted",
      );
      if (await sendDarbinieksMenu(recipient, { ...scope, language: replyLanguage }, text))
        return;
      return sendWorkerMenu(
        recipient,
        scope.organizationId,
        replyLanguage,
        text,
        scope.canInspect,
      );
    }
  }
}
