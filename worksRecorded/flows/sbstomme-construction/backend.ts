import "server-only";
import { prisma } from "@/lib/utils/db";
import { handleProjectSelector } from "@/lib/utils/whatsapp-helpers/shared/projectSelector";
import { sendMessage } from "@/lib/utils/whatsapp-helpers/shared/sender";
import { approvedActor, type Principal } from "./access";
import { roleNames } from "./permissions";
import { workerLanguage, workerText } from "./whatsapp-language";
import { handleWorkerMenuAction, sendWorkerMenu } from "./worker-menu";
import type { WorkerMenuAction } from "./worker-menu-actions";

export async function handleSbStommeWhatsapp(args: {
  principal: Principal;
  organizationId: string | null;
  siteId: string | null;
  recipient: string | null;
  workerAction?: WorkerMenuAction | null;
}) {
  if (!args.recipient) return;
  const access =
    args.organizationId && args.siteId
      ? await approvedActor(
          prisma,
          args.siteId,
          args.principal,
          args.organizationId,
        )
      : null;
  if (access?.actor.role === "worker" && args.workerAction) {
    const language = workerLanguage(access.language);
    try {
      await handleWorkerMenuAction(
        args.recipient,
        {
          organizationId: access.organizationId,
          siteId: access.actor.siteId,
          workerId: access.actor.workerId,
          language,
        },
        args.workerAction,
      );
    } catch (error) {
      console.error("SB Stomme WhatsApp menu action failed", {
        action: args.workerAction.kind,
        type: error instanceof Error ? error.name : "Unknown",
      });
      await sendWorkerMenu(
        args.recipient,
        language,
        `${workerText(language, "actionFailed")} ${workerText(language, "chooseAction")}`,
      ).catch(() =>
        sendMessage(
          args.recipient,
          `${workerText(language, "actionFailed")} ${workerText(language, "startForm")}`,
        ),
      );
    }
    return;
  }
  const body = access
    ? `Piekļuve apstiprināta. Loma — ${roleNames[access.actor.role]}.`
    : "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vai projekta vadītāju.";
  await sendMessage(
    args.recipient,
    args.principal.kind === "user"
      ? `${body} Lai mainītu projektu, rakstiet “Projekts”.`
      : access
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
