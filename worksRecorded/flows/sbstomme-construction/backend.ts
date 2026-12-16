import "server-only";
import { prisma } from "@/lib/utils/db";
import { handleProjectSelector } from "@/lib/utils/whatsapp-helpers/shared/projectSelector";
import { sendMessage } from "@/lib/utils/whatsapp-helpers/shared/sender";
import {
  type ApprovedWorkerProject,
  approvedActor,
  listApprovedSbStommeWorkerProjects,
  type Principal,
} from "./access";
import { roleNames } from "./permissions";
import { workerText } from "./whatsapp-language";
import { handleWorkerMenuAction, sendWorkerMenu } from "./worker-menu";
import type { WorkerMenuAction } from "./worker-menu-actions";

export async function handleSbStommeWhatsapp(args: {
  principal: Principal;
  organizationId: string | null;
  siteId: string | null;
  recipient: string | null;
  workerAction?: WorkerMenuAction | null;
  workerProjects?: ApprovedWorkerProject[];
}) {
  const { principal, organizationId, siteId, recipient, workerAction } = args;
  if (!recipient) return;
  const projects =
    principal.kind === "worker"
      ? (args.workerProjects ??
        (await listApprovedSbStommeWorkerProjects(
          prisma,
          organizationId,
          principal.id,
        )))
      : [];
  if (
    principal.kind === "worker" &&
    organizationId &&
    projects.length &&
    workerAction
  ) {
    const language = (projects.find(({ id }) => id === siteId) ?? projects[0])
      .language;
    try {
      await handleWorkerMenuAction(
        recipient,
        {
          organizationId,
          workerId: principal.id,
          language,
          projects,
        },
        workerAction,
      );
    } catch (error) {
      console.error("SB Stomme WhatsApp menu action failed", {
        action: workerAction.kind,
        type: error instanceof Error ? error.name : "Unknown",
      });
      await sendWorkerMenu(
        recipient,
        language,
        `${workerText(language, "actionFailed")} ${workerText(language, "chooseAction")}`,
      ).catch(() =>
        sendMessage(
          recipient,
          `${workerText(language, "actionFailed")} ${workerText(language, "startForm")}`,
        ),
      );
    }
    return;
  }
  const access =
    principal.kind === "user" && organizationId && siteId
      ? await approvedActor(prisma, siteId, principal, organizationId)
      : null;
  const role = access?.actor.role ?? (projects.length ? "worker" : null);
  const body = role
    ? `Piekļuve apstiprināta. Loma — ${roleNames[role]}.`
    : "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vai projekta vadītāju.";
  await sendMessage(
    recipient,
    principal.kind === "user"
      ? `${body} Lai mainītu projektu, rakstiet “Projekts”.`
      : role
        ? `${body} Raksti “Izvēlne”, lai atvērtu darbību sarakstu.`
        : body,
  );
}

export async function handleSbStommeManager(args: {
  user: { id: string } & Record<string, unknown>;
  from: string | null;
  formData: FormData;
}) {
  const { user, formData } = args;
  const body = String(formData.get("Body") ?? "").trim();
  if (
    formData.get("NumMedia") === "0" &&
    /^(change|project|projekts)$/i.test(body)
  ) {
    await handleProjectSelector({
      user,
      body,
      to: args.from,
      username: String(user.firstName ?? ""),
    });
    return;
  }
  await handleSbStommeWhatsapp({
    principal: { kind: "user", id: user.id },
    organizationId:
      typeof user.organizationId === "string" ? user.organizationId : null,
    siteId:
      typeof user.lastSelectedSiteIdforWhatsapp === "string"
        ? user.lastSelectedSiteIdforWhatsapp
        : null,
    recipient: args.from,
  });
}
