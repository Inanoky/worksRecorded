import "server-only";
import { prisma } from "@/lib/utils/db";
import { sendMetaGraphMessage } from "@/lib/utils/whatsapp-helpers/meta/sender";
import { handleProjectSelector } from "@/lib/utils/whatsapp-helpers/shared/projectSelector";
import {
  getMetaReplyContext,
  sendMessage,
} from "@/lib/utils/whatsapp-helpers/shared/sender";
import { approvedActor, type Principal } from "./access";
import { roleNames } from "./permissions";
import { getWorkFormConfig, issueWorkFormToken } from "./work-form-token";

async function sendWorkForm(
  recipient: string,
  config: NonNullable<ReturnType<typeof getWorkFormConfig>>,
  scope: { organizationId: string; siteId: string; workerId: string },
) {
  const context = getMetaReplyContext();
  if (!context) throw new Error("Missing Meta reply context");
  await sendMetaGraphMessage({
    businessPhoneNumberId: context.businessPhoneNumberId,
    recipient,
    body: {
      type: "interactive",
      interactive: {
        type: "flow",
        body: {
          text: "Pārbaudiet, kā ievadīt stundas, paveikto darbu un testa fotoattēlus.",
        },
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_id: config.flowId,
            flow_token: issueWorkFormToken(scope, config),
            flow_cta: "Atvērt darba formu",
            flow_action: "data_exchange",
            mode: config.mode,
          },
        },
      },
    },
  });
}

export async function handleSbStommeWhatsapp(args: {
  principal: Principal;
  organizationId: string | null;
  siteId: string | null;
  recipient: string | null;
  startWorkForm?: boolean;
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
  const formConfig =
    access?.actor.role === "worker" ? getWorkFormConfig() : null;
  if (access?.actor.role === "worker" && args.startWorkForm && formConfig) {
    try {
      await sendWorkForm(args.recipient, formConfig, {
        organizationId: access.organizationId,
        siteId: access.actor.siteId,
        workerId: access.actor.workerId,
      });
    } catch (error) {
      console.error("Could not send SB Stomme WhatsApp form", {
        type: error instanceof Error ? error.name : "Unknown",
      });
      await sendMessage(
        args.recipient,
        "Formu nevar atvērt. Rakstiet “Darbs”, lai mēģinātu vēlreiz.",
      );
    }
    return;
  }
  const body = access
    ? `Piekļuve apstiprināta. Loma — ${roleNames[access.actor.role]}. Izmēģinājuma laikā stundas, darbi un fotoattēli netiek saglabāti.`
    : "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vai projekta vadītāju.";
  await sendMessage(
    args.recipient,
    args.principal.kind === "user"
      ? `${body} Lai mainītu projektu, rakstiet “Projekts”.`
      : formConfig
        ? `${body} Lai pārbaudītu formu, rakstiet “Darbs”.`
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
