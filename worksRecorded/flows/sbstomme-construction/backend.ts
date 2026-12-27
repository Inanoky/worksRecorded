import "server-only";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { managerToolsConfig, readManagerActor } from "./tool-inventory/manager-tools";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { prisma } from "@/lib/utils/db";
import { handleProjectSelector } from "@/lib/utils/whatsapp-helpers/shared/projectSelector";
import { sendMessage } from "@/lib/utils/whatsapp-helpers/shared/sender";
import {
  approvedActor,
  listSbStommeManagerProjects,
  listSbStommeWorkerProjects,
  type Principal,
} from "./access";
import { deviationNumber, deviationText } from "./deviation-copy";
import { getDeviationFormConfig } from "./deviation-form-config";
import {
  canSubmitInspection,
  listInspectionProjects,
} from "./inspection-access";
import { inspectionText } from "./inspection-copy";
import { inspectionNumber } from "./inspection-fields";
import {
  getInspectionFormConfig,
  getSelectedInspectionSession,
  verifyInspectionSession,
} from "./inspection-session";
import { roleNames } from "./permissions";
import { workerLanguage, workerText } from "./whatsapp-language";
import {
  getSelectedWorkFormSession,
  verifyWorkFormToken,
} from "./work-form-token";
import {
  handleWorkerMenuAction,
  sendDarbinieksMenu,
  sendInspectionForm,
  sendManagerInspectionMenu,
  sendManagerTools,
  sendWorkerMenu,
} from "./worker-menu";
import type { WorkerMenuAction } from "./worker-menu-actions";

type ReportCompletionAction = Extract<
  WorkerMenuAction,
  { kind: "reportComplete" }
>;

function completedReportSession(
  action: ReportCompletionAction,
  principal: Principal,
  organizationId: string,
) {
  if (action.report === "deviation") {
    if (principal.kind !== "worker") return null;
    const config = getDeviationFormConfig();
    const root = config && verifyWorkFormToken(action.flowToken, config);
    if (!config || !root || root.siteId !== null) return null;
    const session = getSelectedWorkFormSession(
      root,
      action.projectToken,
      config,
    );
    if (
      !session ||
      session.workerId !== principal.id ||
      session.organizationId !== organizationId
    ) {
      return null;
    }
    return session;
  }
  const config = getInspectionFormConfig();
  const root = config && verifyInspectionSession(action.flowToken, config);
  if (!root || !config) return null;
  const session = getSelectedInspectionSession(
    root,
    action.projectToken,
    config,
  );
  if (
    !session ||
    session.principal.kind !== principal.kind ||
    session.principal.id !== principal.id ||
    session.organizationId !== organizationId
  ) {
    return null;
  }
  return session;
}

export async function handleSbStommeReportCompletion(args: {
  principal: Principal;
  organizationId: string | null;
  recipient: string | null;
  action: ReportCompletionAction;
}) {
  const { principal, organizationId, recipient, action } = args;
  if (!recipient || !organizationId) return false;
  const session = completedReportSession(action, principal, organizationId);
  if (!session) return false;
  const access = await approvedActor(
    prisma,
    session.siteId,
    principal,
    organizationId,
  );
  if (!access) return false;
  const where = {
    id: session.nonce,
    number: action.reportNumber,
    siteId: session.siteId,
    organizationId,
  };
  const report =
    action.report === "deviation"
      ? await prisma.sbStommeDeviation.findFirst({
          where: { ...where, workerId: principal.id },
          select: { number: true },
        })
      : await prisma.sbStommeInspection.findFirst({
          where: {
            ...where,
            submittedByKind: principal.kind,
            submittedById: principal.id,
          },
          select: { number: true },
        });
  if (report?.number !== action.reportNumber) return false;
  const language = access.language ?? workerLanguage(session.language);
  const text =
    action.report === "deviation"
      ? `${deviationText(language, "submitted")} ${deviationNumber(report.number)}`
      : `${inspectionText(language, "submitted")} ${inspectionNumber(report.number)}`;
  if (principal.kind === "user") {
    if (
      canOpenManagerMenu(organizationId, access.actor.role) &&
      await sendDarbinieksMenu(
        recipient,
        { organizationId, userId: principal.id, siteId: session.siteId, language },
        text,
      )
    ) return true;
    await sendManagerInspectionMenu(recipient, text);
  } else {
    if (await sendDarbinieksMenu(recipient, { organizationId, workerId: principal.id, language }, text))
      return true;
    const canInspect = Boolean(
      organizationId !== SB_STOMME_ORGANIZATION_ID && getInspectionFormConfig() &&
      (await listInspectionProjects(prisma, organizationId, principal.id)).length,
    );
    await sendWorkerMenu(recipient, organizationId, language, text, canInspect);
  }
  return true;
}

export async function handleSbStommeWhatsapp(args: {
  principal: Principal;
  organizationId: string | null;
  siteId: string | null;
  recipient: string | null;
  workerAction?: WorkerMenuAction | null;
}) {
  const { principal, organizationId, siteId, recipient, workerAction } = args;
  if (!recipient || workerAction?.kind === "managerTools") return;
  if (workerAction?.kind === "reportComplete") {
    await handleSbStommeReportCompletion({
      principal,
      organizationId,
      recipient,
      action: workerAction,
    });
    return;
  }
  const projects =
    principal.kind === "worker"
      ? await listSbStommeWorkerProjects(
          prisma,
          organizationId,
          principal.id,
        )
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
      if (
        workerAction.kind !== "complete" &&
        await sendDarbinieksMenu(recipient, {
          organizationId,
          workerId: principal.id,
          language,
        })
      ) return;
      const canInspect = Boolean(
        organizationId !== SB_STOMME_ORGANIZATION_ID && getInspectionFormConfig() &&
          ["inspection", "menu", "complete"].includes(workerAction.kind) &&
          (await listInspectionProjects(prisma, organizationId, principal.id))
            .length,
      );
      await handleWorkerMenuAction(
        recipient,
        {
          organizationId,
          workerId: principal.id,
          language,
          projects,
          canInspect,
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
        organizationId,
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
  if (principal.kind === "worker") {
    const profile = !projects.length && organizationId
      ? await prisma.workers.findFirst({
          where: { id: principal.id, ...organizationWorkerWhere(organizationId) },
          select: { whatsappLanguage: true },
        })
      : null;
    const language = projects[0]?.language ?? workerLanguage(profile?.whatsappLanguage);
    return sendMessage(
      recipient,
      workerText(language, projects.length ? "workerAccessMenu" : "accessRevoked"),
    );
  }
  const access =
    organizationId && siteId
      ? await approvedActor(prisma, siteId, principal, organizationId)
      : null;
  const role = access?.actor.role;
  if (organizationId === SB_STOMME_ORGANIZATION_ID) {
    // Keep an authorized site on the invitation for Instrumenti, even on first use
    // or when access to the previously selected project was removed.
    const anchor = siteId && canOpenManagerMenu(organizationId, role)
      ? siteId
      : (await listSbStommeManagerProjects(prisma, organizationId, principal.id))[0]?.id;
    if (anchor && await sendDarbinieksMenu(recipient, {
      organizationId, userId: principal.id, siteId: anchor, language: "lv",
    })) return;
  }
  if (access && organizationId && siteId && getInspectionFormConfig()) {
    return sendManagerInspectionMenu(
      recipient,
      `Piekļuve apstiprināta. Loma — ${roleNames[access.actor.role]}. Lai mainītu projektu, rakstiet “Projekts”.`,
    );
  }
  const body = role
    ? `Piekļuve apstiprināta. Loma — ${roleNames[role]}.`
    : "Piekļuve projektam nav apstiprināta. Sazinieties ar darbu vai projekta vadītāju.";
  await sendMessage(
    recipient,
    `${body} Lai mainītu projektu, rakstiet “Projekts”.`,
  );
}

function canOpenManagerMenu(organizationId: string | null, role?: string) {
  return organizationId === SB_STOMME_ORGANIZATION_ID &&
    (role === "project_manager" || role === "foreman");
}

export async function tryOpenManagerTools(
  user: { id: string } & Record<string, unknown>,
  recipient: string | null,
) {
  const { organizationId, lastSelectedSiteIdforWhatsapp: siteId } = user;
  if (!recipient || organizationId !== SB_STOMME_ORGANIZATION_ID || typeof siteId !== "string" || !managerToolsConfig()) return false;
  if (!(await readManagerActor(prisma, organizationId, siteId, user.id))) return false;
  return sendManagerTools(recipient, organizationId, siteId, user.id);
}

export async function tryOpenManagerInspection(
  user: { id: string } & Record<string, unknown>,
  recipient: string | null,
) {
  const { organizationId, lastSelectedSiteIdforWhatsapp: siteId } = user;
  if (
    !recipient ||
    !getInspectionFormConfig() ||
    typeof organizationId !== "string" ||
    typeof siteId !== "string"
  )
    return false;
  const principal = { kind: "user" as const, id: user.id };
  if (!(await canSubmitInspection(prisma, siteId, organizationId, principal)))
    return false;
  await sendInspectionForm(recipient, {
    principal,
    organizationId,
    siteId,
    language: "lv",
  });
  return true;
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
    (/^(change|project|projekts)$/i.test(body) ||
      (user.organizationId === SB_STOMME_ORGANIZATION_ID && !user.lastSelectedSiteIdforWhatsapp && /^\d+$/.test(body)))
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
