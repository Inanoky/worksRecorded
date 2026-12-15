import "server-only";
import { prisma } from "@/lib/utils/db";
import { sendMetaGraphMessage } from "@/lib/utils/whatsapp-helpers/meta/sender";
import { getMetaReplyContext } from "@/lib/utils/whatsapp-helpers/shared/sender";
import { summarizeDiaryChanges } from "./diary-change-display";
import { readDiaryEditHistory } from "./diary-edit-history";
import { diaryEntryRevision } from "./diary-record";
import { canChangeEntry } from "./permissions";
import {
  type WorkerLanguage,
  workerLocale,
  workerText,
} from "./whatsapp-language";
import {
  approvedReportMessage,
  findWorkerReport,
  type WorkerReportScope,
  workerReportEditedAt,
  workerReportWhere,
} from "./work-form-report";
import {
  getWorkFormConfig,
  issueWorkFormToken,
  verifyWorkFormToken,
} from "./work-form-token";
import {
  type WorkerMenuAction,
  workerMenuReplies,
  workerRecordReplyId,
} from "./worker-menu-actions";

const pageSize = 8;
type MenuScope = WorkerReportScope & { language: WorkerLanguage };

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
    help: {
      id: workerMenuReplies.help.id,
      title: workerText(language, "help"),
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

export function sendWorkerMenu(
  recipient: string,
  language: WorkerLanguage,
  text = workerText(language, "chooseAction"),
) {
  const buttons = replies(language);
  return sendButtons(recipient, text, [
    buttons.new,
    buttons.list,
    buttons.help,
  ]);
}

function sendWorkForm(
  recipient: string,
  scope: MenuScope,
  edit?: { id: string; revision: string },
) {
  const config = getWorkFormConfig();
  const { language } = scope;
  if (!config) {
    return sendButtons(recipient, workerText(language, "formUnavailable"), [
      replies(language).menu,
    ]);
  }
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
        flow_token: issueWorkFormToken({ ...scope, edit }, config),
        flow_cta: workerText(language, edit ? "openEdit" : "openForm"),
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
}

function shorten(text: string, limit: number) {
  const characters = Array.from(text);
  return characters.length <= limit
    ? text
    : `${characters.slice(0, limit - 1).join("")}…`;
}

function workTitle(
  language: WorkerLanguage,
  work: string | null,
  limit: number,
) {
  return shorten(
    work?.replace(/\s+/gu, " ").trim() || workerText(language, "noWork"),
    limit,
  );
}

function status(language: WorkerLanguage, approvedAt: Date | null) {
  return workerText(language, approvedAt ? "approved" : "awaitingApproval");
}

function dateLabel(language: WorkerLanguage, date: Date | null) {
  return date
    ? new Intl.DateTimeFormat(workerLocale(language), {
        timeZone: "Europe/Riga",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date)
    : workerText(language, "noDate");
}

async function sendReportList(
  recipient: string,
  scope: MenuScope,
  before?: number,
) {
  const { language } = scope;
  const buttons = replies(language);
  const entries = await prisma.sitediaryrecords.findMany({
    where: {
      ...workerReportWhere(scope),
      ...(before ? { diaryNumber: { lt: before } } : {}),
    },
    select: {
      diaryNumber: true,
      Date: true,
      Works: true,
      sbStommeApprovedAt: true,
      evalMetadata: true,
    },
    orderBy: { diaryNumber: "desc" },
    take: pageSize + 1,
  });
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
      const work = workTitle(
        language,
        entry.Works,
        72 - date.length - state.length - edited.length - 6,
      );
      return {
        id: workerRecordReplyId("view", entry.diaryNumber),
        title: workerText(language, "reportNumber", {
          number: entry.diaryNumber,
        }),
        description: `${date} · ${work} · ${state}${edited}`,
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
  const entry = await findWorkerReport(prisma, scope, { diaryNumber });
  const navigation = [buttons.list, buttons.menu];
  const editRecovery = [buttons.new, ...navigation];
  if (!entry)
    return sendButtons(
      recipient,
      workerText(language, "entryUnavailable"),
      kind === "edit" ? editRecovery : navigation,
    );
  const mayEdit = canChangeEntry(
    { role: "worker", ...scope },
    { ...entry, siteId: scope.siteId },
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
    });
  }
  const latestEdit = readDiaryEditHistory(entry).at(-1);
  const editedAt = workerReportEditedAt(entry);
  const details = [
    `${workerText(language, "reportNumber", { number: diaryNumber })} · ${dateLabel(language, entry.Date)}`,
    workTitle(language, entry.Works, 650),
    status(language, entry.sbStommeApprovedAt),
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
  action: WorkerMenuAction,
) {
  const { language } = scope;
  switch (action.kind) {
    case "menu":
      return sendWorkerMenu(
        recipient,
        language,
        action.showAccess
          ? `${workerText(language, "accessApproved")} ${workerText(language, "chooseAction")}`
          : undefined,
      );
    case "new":
      return sendWorkForm(recipient, scope);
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
    case "help": {
      const site = await prisma.site.findUnique({
        where: { id: scope.siteId },
        select: { name: true },
      });
      return sendButtons(
        recipient,
        [
          workerText(language, "projectHelp", {
            project: site?.name.slice(0, 200) || "SB Stomme",
          }),
          workerText(language, "editHelp"),
        ].join("\n\n"),
        [replies(language).menu],
      );
    }
    case "complete": {
      const config = getWorkFormConfig();
      const session = config && verifyWorkFormToken(action.flowToken, config);
      if (
        !session ||
        session.organizationId !== scope.organizationId ||
        session.siteId !== scope.siteId ||
        session.workerId !== scope.workerId
      )
        return;
      const entry = await findWorkerReport(prisma, scope, {
        diaryNumber: action.diaryNumber,
      });
      if (entry?.id === (session.edit?.id ?? session.nonce))
        return sendWorkerMenu(
          recipient,
          language,
          session.edit ? workerText(language, "editedTitle") : undefined,
        );
    }
  }
}
