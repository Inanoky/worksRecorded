import { deviationDiaryLabel } from "./deviation-copy";
import { SB_STOMME_DEVIATION_TOKEN_PREFIX } from "./deviation-form-config";
import { INSPECTION_TOKEN_PREFIX } from "./inspection-session";
import {
  isWorkFormCommand,
  SB_STOMME_WORK_FORM_TOKEN_PREFIX,
} from "./work-form-token";

export const workerMenuReplies = {
  menu: { id: "sbstomme:menu", title: "Izvēlne" },
  new: { id: "sbstomme:new", title: "Iesniegt darbu" },
  managerTools: { id: "sbstomme:manager-tools", title: "Instrumenti" },
  inspection: { id: "sbstomme:inspection", title: "Pieņemšanas kontrole" },
  deviation: { id: "sbstomme:deviation", title: deviationDiaryLabel },
  list: { id: "sbstomme:list", title: "Mani ieraksti" },
} as const;

type RecordAction = "before" | "view" | "edit";

export type WorkerMenuAction =
  | { kind: "menu"; showAccess?: boolean }
  | { kind: Exclude<keyof typeof workerMenuReplies, "menu"> }
  | { kind: RecordAction; diaryNumber: number }
  | {
      kind: "complete";
      flowToken: string;
      diaryNumber: number;
      projectToken?: string;
    }
  | {
      kind: "reportComplete";
      report: "deviation" | "inspection";
      flowToken: string;
      projectToken: string;
      reportNumber: number;
    };

export function workerRecordReplyId(kind: RecordAction, diaryNumber: number) {
  return `sbstomme:${kind}:${diaryNumber}`;
}

function parseDiaryNumber(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const number = Number(value);
  return number <= 2_147_483_647 ? number : null;
}

function readFormCompletion(response: unknown): WorkerMenuAction | null {
  if (typeof response !== "string" || response.length > 4096) return null;
  try {
    const data = JSON.parse(response);
    const diaryNumber = parseDiaryNumber(data?.diary_number);
    const flowToken = data?.flow_token;
    const reportNumber = parseDiaryNumber(data?.report_number);
    const projectToken = data?.project_token;
    if (
      diaryNumber &&
      typeof flowToken === "string" &&
      flowToken.startsWith(SB_STOMME_WORK_FORM_TOKEN_PREFIX)
    )
      return {
        kind: "complete",
        flowToken,
        diaryNumber,
        ...(typeof data.project_token === "string" && data.project_token
          ? { projectToken: data.project_token }
          : {}),
      };
    if (
      reportNumber &&
      typeof flowToken === "string" &&
      typeof projectToken === "string"
    ) {
      const report =
        flowToken.startsWith(SB_STOMME_DEVIATION_TOKEN_PREFIX) &&
        projectToken.startsWith(SB_STOMME_DEVIATION_TOKEN_PREFIX)
          ? "deviation"
          : flowToken.startsWith(INSPECTION_TOKEN_PREFIX) &&
              projectToken.startsWith(INSPECTION_TOKEN_PREFIX)
            ? "inspection"
            : null;
      if (report) {
        return {
          kind: "reportComplete",
          report,
          flowToken,
          projectToken,
          reportNumber,
        };
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function readWorkerMenuAction(message: {
  type?: string;
  text?: { body?: unknown };
  interactive?: {
    type?: string;
    button_reply?: { id?: unknown };
    list_reply?: { id?: unknown };
    nfm_reply?: { response_json?: unknown };
  };
}): WorkerMenuAction | null {
  if (message?.type === "text") {
    const body = message.text?.body;
    if (
      typeof body === "string" &&
      /^(pieņemšanas kontrole|pārbaude|inspection|приёмочный контроль|проверка)$/iu.test(
        body.trim(),
      )
    )
      return { kind: "inspection" };
    if (isWorkFormCommand(body)) return { kind: "new" };
    if (typeof body !== "string") return null;
    return {
      kind: "menu",
      showAccess: !/^(sveiki|izvēlne|izvelne|menu|меню|привет)$/iu.test(
        body.trim(),
      ),
    };
  }
  if (
    message?.type === "image" ||
    message?.type === "audio" ||
    message?.type === "document"
  )
    return { kind: "menu", showAccess: true };
  if (message?.type !== "interactive") return null;
  const reply = message.interactive;
  if (reply?.type === "nfm_reply")
    return readFormCompletion(reply.nfm_reply?.response_json);
  const id =
    reply?.type === "button_reply"
      ? reply.button_reply?.id
      : reply?.type === "list_reply"
        ? reply.list_reply?.id
        : null;
  if (typeof id !== "string" || id.length > 200) return null;
  if (id === workerMenuReplies.menu.id || id === "sbstomme:help")
    return { kind: "menu" };
  if (id === workerMenuReplies.new.id) return { kind: "new" };
  if (id === workerMenuReplies.managerTools.id) return { kind: "managerTools" };
  if (id === workerMenuReplies.inspection.id) return { kind: "inspection" };
  if (id === workerMenuReplies.deviation.id) return { kind: "deviation" };
  if (id === workerMenuReplies.list.id) return { kind: "list" };
  const match = /^sbstomme:(before|view|edit):(\d{1,10})$/.exec(id);
  const diaryNumber = parseDiaryNumber(match?.[2]);
  if (!diaryNumber || !match) return null;
  const kind = match[1];
  if (kind === "before" || kind === "view" || kind === "edit")
    return { kind, diaryNumber };
  return null;
}
