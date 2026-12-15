import "server-only";
import { prisma } from "@/lib/utils/db";
import { sendMetaGraphMessage } from "@/lib/utils/whatsapp-helpers/meta/sender";
import { getMetaReplyContext } from "@/lib/utils/whatsapp-helpers/shared/sender";
import { diaryEntryRevision } from "./diary-record";
import { canChangeEntry } from "./permissions";
import {
  approvedReportMessage,
  findWorkerReport,
  type WorkerReportScope,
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
const reportDate = new Intl.DateTimeFormat("lv-LV", {
  timeZone: "Europe/Riga",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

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

export function sendWorkerMenu(recipient: string, text = "Ko vēlies darīt?") {
  return sendButtons(recipient, text, [
    workerMenuReplies.new,
    workerMenuReplies.list,
    workerMenuReplies.help,
  ]);
}

function sendWorkForm(
  recipient: string,
  scope: WorkerReportScope,
  edit?: { id: string; revision: string },
) {
  const config = getWorkFormConfig();
  if (!config) {
    return sendButtons(recipient, "Darba forma pašlaik nav pieejama.", [
      workerMenuReplies.menu,
    ]);
  }
  return sendInteractive(recipient, {
    type: "flow",
    body: {
      text: edit
        ? "Pārbaudi un labo iesniegtā darba datus."
        : "Norādi stundas, paveikto darbu un fotoattēlus.",
    },
    action: {
      name: "flow",
      parameters: {
        flow_message_version: "3",
        flow_id: config.flowId,
        flow_token: issueWorkFormToken({ ...scope, edit }, config),
        flow_cta: edit ? "Atvērt labojumu" : "Atvērt darba formu",
        flow_action: "data_exchange",
        mode: config.mode,
      },
    },
  });
}

function workTitle(work: string | null, limit: number) {
  const text = work?.replace(/\s+/gu, " ").trim() || "Darbs";
  const characters = Array.from(text);
  return characters.length <= limit
    ? text
    : `${characters.slice(0, limit - 1).join("")}…`;
}

function status(approvedAt: Date | null) {
  return approvedAt ? "Apstiprināts" : "Gaida apstiprinājumu";
}

function dateLabel(date: Date | null) {
  return date ? reportDate.format(date) : "Datums nav norādīts";
}

async function sendReportList(
  recipient: string,
  scope: WorkerReportScope,
  before?: number,
) {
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
    },
    orderBy: { diaryNumber: "desc" },
    take: pageSize + 1,
  });
  if (!entries.length) {
    return sendButtons(
      recipient,
      before ? "Vecāku ierakstu nav." : "Tev vēl nav iesniegtu darbu.",
      [
        ...(before ? [workerMenuReplies.list] : [workerMenuReplies.new]),
        workerMenuReplies.menu,
      ],
    );
  }
  const page = entries.slice(0, pageSize);
  const rows: { id: string; title: string; description?: string }[] = page.map(
    (entry) => {
      const date = dateLabel(entry.Date);
      const state = status(entry.sbStommeApprovedAt);
      const work = workTitle(entry.Works, 72 - date.length - state.length - 6);
      return {
        id: workerRecordReplyId("view", entry.diaryNumber),
        title: `Ieraksts Nr. ${entry.diaryNumber}`,
        description: `${date} · ${work} · ${state}`,
      };
    },
  );
  if (entries.length > pageSize) {
    rows.push({
      id: workerRecordReplyId("before", page[page.length - 1].diaryNumber),
      title: "Vecāki ieraksti",
    });
  }
  rows.push(workerMenuReplies.menu);
  return sendInteractive(recipient, {
    type: "list",
    body: { text: "Izvēlies iesniegto darbu." },
    action: {
      button: "Mani ieraksti",
      sections: [{ title: "Mani ieraksti", rows }],
    },
  });
}

async function sendReportDetails(
  recipient: string,
  scope: WorkerReportScope,
  kind: "view" | "edit",
  diaryNumber: number,
) {
  const entry = await findWorkerReport(prisma, scope, { diaryNumber });
  const navigation = [workerMenuReplies.list, workerMenuReplies.menu];
  const editRecovery = [workerMenuReplies.new, ...navigation];
  if (!entry)
    return sendButtons(
      recipient,
      "Ieraksts nav pieejams.",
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
        approvedReportMessage(diaryNumber),
        editRecovery,
      );
    return sendWorkForm(recipient, scope, {
      id: entry.id,
      revision: diaryEntryRevision(entry),
    });
  }
  return sendButtons(
    recipient,
    [
      `Ieraksts Nr. ${diaryNumber} · ${dateLabel(entry.Date)}`,
      workTitle(entry.Works, 650),
      status(entry.sbStommeApprovedAt),
    ].join("\n"),
    [
      ...(mayEdit
        ? [{ id: workerRecordReplyId("edit", diaryNumber), title: "Labot" }]
        : []),
      ...navigation,
    ],
  );
}

export async function handleWorkerMenuAction(
  recipient: string,
  scope: WorkerReportScope,
  action: WorkerMenuAction,
) {
  switch (action.kind) {
    case "menu":
      return sendWorkerMenu(
        recipient,
        action.showAccess
          ? "Piekļuve apstiprināta. Ko vēlies darīt?"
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
          `Tavs projekts — ${site?.name.slice(0, 200) || "SB Stomme"}.`,
          "Lai labotu iesniegumu, atver “Mani ieraksti”, izvēlies darbu un nospied “Labot”. Labot vari līdz vadītāja apstiprinājumam.",
        ].join("\n\n"),
        [workerMenuReplies.menu],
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
        return sendWorkerMenu(recipient);
    }
  }
}
