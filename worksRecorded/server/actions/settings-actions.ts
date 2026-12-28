"use server";

import { Resend } from "resend";
import { z } from "zod";
import { InvitationEmail } from "@/components/email/InvitationEmail";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import {
  enableDefaultConstructionQuantityProfile,
  hasDefaultConstructionQuantityProfile,
} from "@/flows/default-construction/lib/quantity-plan-actual";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import type { Contact, Reminder, Target } from "@/flows/sbstomme-construction/organization-team";
import {
  requireTeamTarget,
  storeContact,
  storeReminder,
} from "@/flows/sbstomme-construction/organization-team-store";
import { hasSbStommeAssignment } from "@/flows/sbstomme-construction/scope";
import {
  type WorkerLanguage,
  workerLanguageSchema,
} from "@/flows/sbstomme-construction/whatsapp-language";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { isZtcProductionFlowRuntime } from "@/lib/production-flow/runtime-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { sendManualWhatsappReminder } from "@/lib/whatsapp-reminders/engine";
import { getOrganizationIdByUserId, orgCheck } from "@/server/actions/shared-actions";

const ORG_CODE = "org_ed664b1eedd";

// NOTE: don't log your API key
const hasKey = Boolean(process.env.RESEND_API_KEY);
if (!hasKey) {
  console.warn("[inviteUserByEmail] RESEND_API_KEY is missing in env.");
}

const resend = new Resend(process.env.RESEND_API_KEY);
const inviteEmailSchema = z
  .string()
  .trim()
  .email("Invalid email")
  .transform((value) => value.toLowerCase());

function queueInvitation(email: string) {
  const link = `https://worksrecorded.com/api/auth/register?org_code=${ORG_CODE}&login_hint=${encodeURIComponent(
    email,
  )}`;

  return resend.emails.send({
    from: "WorksRecorded <noreply@updates.worksrecorded.com>",
    to: email,
    subject: "WorksRecorded – Invitation to join",
    react: InvitationEmail({ invitationUrl: link }),
    text: `You have been invited to join WorksRecorded. Create your account: ${link}`,
  });
}

export async function saveSbTeamContact(contact: Contact, target?: Target, email?: string) {
  if (!email) return storeContact(contact, target);
  return storeContact(contact, target, {
    email,
    deliver: async (address) => !(await queueInvitation(address)).error,
  });
}

export async function saveSbTeamReminder(target: Target, data: Reminder) {
  return storeReminder(target, data);
}

export async function runSbTeamAction(target: Target, action: "send" | "remove") {
  const viewer = await requireTeamTarget(target, action === "send");
  if (action === "send")
    return sendManualReminder({ targetType: target.kind, targetId: target.id });
  if (action !== "remove" || (target.kind === "user" && target.id === viewer))
    return { ok: false };
  return target.kind === "worker"
    ? deleteOrganizationWorker(target.id)
    : deleteOrganizationUser(target.id);
}

export async function getSbTeamProjects(userId: string) {
  const viewer = await requireTeamTarget({ kind: "user", id: userId });
  const { listSbStommeManagerProjects } = await import("@/flows/sbstomme-construction/access");
  const projects = (id: string) =>
    listSbStommeManagerProjects(prisma, SB_STOMME_ORGANIZATION_ID, id);
  const available = await projects(viewer);
  const assigned = viewer === userId ? available : await projects(userId);
  const ids = new Set(assigned.map(({ id }) => id));
  return available.map(({ id, name }) => ({ id, name, assigned: ids.has(id) }));
}

/**
 * Sends an org-scoped Kinde signup link to the given email.
 * Adds debug logs for troubleshooting.
 */
export async function inviteUserByEmail(formData: FormData) {
  try {
    const emailRaw = formData.get("email");
    const organizationId = String(formData.get("organizationId") || "").trim();
    console.log("[inviteUserByEmail] raw email from formData:", emailRaw);
    const parsedEmail = inviteEmailSchema.safeParse(String(emailRaw || ""));
    if (!parsedEmail.success)
      return { ok: false, message: "Please provide a valid email" };
    const email = parsedEmail.data;
    if (!organizationId)
      return { ok: false, message: "Organization is required" };

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingUser) {
      return { ok: false, message: "User with this email already exists" };
    }

    const result = await queueInvitation(email);

    // Resend returns `{ id?: string, error?: any }`
    console.log("[inviteUserByEmail] resend.emails.send() result:", result);

    if ((result as any)?.error) {
      console.error(
        "[inviteUserByEmail] Resend error payload:",
        (result as any).error,
      );
      return {
        ok: false,
        message:
          (result as any).error?.message ||
          (result as any).error ||
          "Resend returned an error",
      };
    }

    const messageId = (result as any)?.id ?? "(no id)";
    console.log(
      "[inviteUserByEmail] email queued successfully. id:",
      messageId,
    );

    const created = await saveTemporaryUser(email, organizationId);
    if (!created.ok) {
      return {
        ok: false,
        message:
          created.message ?? "Invitation was sent, but saving user failed",
      };
    }

    return { ok: true };
  } catch (err: any) {
    // Log as much as possible without leaking secrets
    console.error("[inviteUserByEmail] exception name:", err?.name);
    console.error("[inviteUserByEmail] exception message:", err?.message);
    console.error("[inviteUserByEmail] exception stack:", err?.stack);

    // Some SDK/network libs expose response details like this:
    if (err?.status)
      console.error("[inviteUserByEmail] http status:", err.status);
    if (err?.response) {
      try {
        const body = await err.response.text?.();
        console.error("[inviteUserByEmail] http response body:", body);
      } catch {
        // ignore if not readable
      }
    }

    return { ok: false, message: err?.message ?? "Failed to send email" };
  }
}

export async function getUserData(orgId) {
  const users = await prisma.user.findMany({
    where: { organizationId: orgId },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      phone: true,
      role: true,
      status: true,
      reminderTime: true,
      remindersEnabled: true,
      reminderText: true,
    },
  });

  return users;
}

export async function editUserData(id, data) {
  if (data.phone !== undefined) {
    const target = await prisma.user.findUnique({ where: { id }, select: { organizationId: true } });
    if (target?.organizationId === SB_STOMME_ORGANIZATION_ID)
      throw new Error("Izmantojiet organizācijas komandas iestatījumus.");
  }
  await prisma.user.update({
    where: { id },
    data,
  });

  return "Success";
}

export async function saveTemporaryUser(email: string, organizationId: string) {
  console.log("[saveTemporaryUser] called with:", { email, organizationId });

  try {
    const parsedEmail = inviteEmailSchema.safeParse(email);
    if (!parsedEmail.success) {
      return { ok: false, message: "Please provide a valid email" };
    }

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: parsedEmail.data, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingUser) {
      return { ok: false, message: "User with this email already exists" };
    }

    await prisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: parsedEmail.data,
        firstName: "", // placeholder
        lastName: "", // placeholder
        profileImage: "", // placeholder
        organizationId: organizationId,
        status: "pending",
      },
    });

    console.log("[saveTemporaryUser] success:", { email, organizationId });
    return { ok: true };
  } catch (e: any) {
    console.log("[saveTemporaryUser] error:", e?.message);
    return {
      ok: false,
      message: e?.message ?? "Failed to save temporary user",
    };
  }
}

//--------------Settings mode----------------

export type SiteDiaryMode = "sorting" | "nosorting";

function buildConfig(mode: SiteDiaryMode, currentConfig?: unknown) {
  let config: Record<string, any> = structuredClone(defaultConfig);

  if (!config.AIpromptToUse) {
    config.AIpromptToUse = {
      Type: "noRender",
      Client: "DEPROM",
    };
  }

  config.AIpromptToUse.Client = mode === "sorting" ? "DEPROM" : "NoSorting";

  if (
    hasDefaultConstructionQuantityProfile(
      currentConfig as Record<string, any> | null,
    )
  ) {
    config = enableDefaultConstructionQuantityProfile(config);
  }

  return config;
}

export async function getSiteDiaryMode(siteId: string) {
  const user = await requireUser();
  await orgCheck(user.id, siteId);

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: {
      siteDiaryMode: true,
      siteDiaryRecordsMap: true,
    },
  });

  if (!site) {
    throw new Error("Site not found");
  }

  return {
    mode: (site.siteDiaryMode as SiteDiaryMode | null) ?? "sorting",
    config: site.siteDiaryRecordsMap,
  };
}

export async function saveSiteDiaryMode(siteId: string, mode: SiteDiaryMode) {
  const user = await requireUser();
  const authorizedSite = await orgCheck(user.id, siteId);
  if (!authorizedSite) throw new Error("Project access denied");
  if (await isZtcProductionFlowRuntime({ siteId, organizationId: authorizedSite.organizationId })) {
    throw new Error("Production settings must be edited through the production flow.");
  }

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { siteDiaryRecordsMap: true },
  });
  if (!site) throw new Error("Site not found");

  const config = buildConfig(mode, site.siteDiaryRecordsMap);

  await prisma.site.update({
    where: { id: siteId },
    data: {
      siteDiaryMode: mode,
      siteDiaryRecordsMap: config,
    },
  });

  return { success: true };
}

async function workerSettingsOrganization() {
  return getOrganizationIdByUserId((await requireUser()).id);
}

async function workerProjectFields(
  organizationId: string,
  siteId?: string | null,
) {
  const assignment = await prisma.flowAssignment.findUnique({
    where: { organizationId },
  });
  if (hasSbStommeAssignment(assignment, organizationId)) {
    return { organizationId, siteId: null };
  }
  if (siteId) {
    const site = await prisma.site.findFirst({
      where: { id: siteId, organizationId },
      select: { id: true },
    });
    if (!site) return null;
  }
  return { siteId };
}

export async function getOrganizationWorkers(orgId: string, includeProjects = true) {
  if (!orgId || (await workerSettingsOrganization()) !== orgId)
    throw new Error("Nav piekļuves organizācijas darbiniekiem.");
  const projects = includeProjects ? await prisma.site.findMany({
    where: { organizationId: orgId },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  }) : [];

  const workers = await prisma.workers.findMany({
    where: organizationWorkerWhere(orgId),
    select: {
      id: true,
      name: true,
      surname: true,
      role: true,
      phone: true,
      whatsappLanguage: true,
      siteId: true,
      reminderTime: true,
      remindersEnabled: true,
      reminderText: true,
    },
    orderBy: [{ name: "asc" }, { surname: "asc" }],
  });

  return { workers, projects };
}

export async function updateWorkerOrganizationSettings(
  workerId: string,
  data: {
    siteId?: string | null;
    name?: string | null;
    surname?: string | null;
    role?: string | null;
    phone?: string | null;
    whatsappLanguage?: WorkerLanguage;
    reminderTime?: Date | null;
    remindersEnabled?: boolean;
    reminderText?: string | null;
    timezone?: string | null;
  },
) {
  const organizationId = await workerSettingsOrganization();
  const language = workerLanguageSchema.optional().safeParse(data.whatsappLanguage);
  if (!organizationId || !language.success) return { ok: false };
  if (organizationId === SB_STOMME_ORGANIZATION_ID && data.phone !== undefined)
    return { ok: false, message: "Izmantojiet organizācijas komandas iestatījumus." };
  const projectFields = await workerProjectFields(organizationId, data.siteId);
  if (!projectFields) return { ok: false };

  const result = await prisma.workers.updateMany({
    where: { id: workerId, ...organizationWorkerWhere(organizationId) },
    data: {
      ...projectFields,
      name: data.name,
      surname: data.surname,
      role: data.role,
      phone: data.phone,
      reminderTime: data.reminderTime,
      remindersEnabled: data.remindersEnabled,
      reminderText: data.reminderText,
      timezone: data.timezone,
      ...(language.data ? { whatsappLanguage: language.data } : {}),
    },
  });

  return { ok: result.count === 1 };
}

export async function createOrganizationWorker(data: {
  organizationId: string;
  siteId?: string | null;
  name: string;
  surname?: string | null;
  phone?: string | null;
  role?: string | null;
  whatsappLanguage?: WorkerLanguage;
}) {
  const organizationId = await workerSettingsOrganization();
  const language = workerLanguageSchema.optional().safeParse(data.whatsappLanguage);
  if (
    !organizationId ||
    organizationId !== data.organizationId ||
    !language.success
  )
    return { ok: false };
  if (organizationId === SB_STOMME_ORGANIZATION_ID && data.phone !== undefined)
    return { ok: false, message: "Izmantojiet organizācijas komandas iestatījumus." };
  const projectFields = await workerProjectFields(organizationId, data.siteId);
  if (!projectFields) return { ok: false };

  const created = await prisma.workers.create({
    data: {
      organizationId,
      siteId: projectFields.siteId ?? null,
      name: data.name.trim(),
      surname: data.surname?.trim() || null,
      phone: data.phone?.trim() || null,
      role: data.role?.trim() || null,
      ...(language.data ? { whatsappLanguage: language.data } : {}),
      remindersEnabled: false,
      timezone: "Europe/Riga",
    },
    select: { id: true },
  });

  return { ok: true, id: created.id };
}

export async function deleteOrganizationWorker(workerId: string) {
  const worker = await prisma.workers.findUnique({
    where: { id: workerId },
    select: { id: true },
  });

  if (!worker) {
    return { ok: true };
  }

  await prisma.$transaction([
    prisma.whatsAppIdentity.updateMany({
      where: { workerId },
      data: { workerId: null },
    }),
    prisma.workers.update({
      where: { id: workerId },
      data: {
        organizationId: null,
        siteId: null,
        phone: null,
        isClockedIn: false,
        remindersEnabled: false,
        reminderTime: null,
        reminderText: null,
        timezone: null,
      },
    }),
  ]);

  await prisma.$executeRaw`
    UPDATE "public"."workers" SET role = NULL WHERE id = ${workerId}
  `;

  await prisma.$executeRaw`
    UPDATE "public"."workers" SET "personalId" = NULL WHERE id = ${workerId}
  `;

  return { ok: true };
}

export async function deleteOrganizationUser(userId: string) {
  await prisma.user.delete({
    where: { id: userId },
  });

  return { ok: true };
}

export async function sendManualReminder(args: {
  targetType: "user" | "worker";
  targetId: string;
  reminderText?: string | null;
}) {
  return await sendManualWhatsappReminder(args);
}

export async function getWhatsappReminderLogs(
  orgId: string,
  filters?: {
    status?: string | null;
    targetType?: string | null;
    cursor?: { id: string; createdAt: string } | null;
  },
) {
  const user = await requireUser();
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { organizationId: true },
  });

  if (!dbUser?.organizationId || dbUser.organizationId !== orgId) {
    throw new Error("Unauthorized");
  }

  const pageSize = 20;
  const cursor = filters?.cursor;
  const cursorDate = cursor
    ? new Date(z.string().datetime().parse(cursor.createdAt))
    : null;
  const records = await prisma.whatsappReminderLog.findMany({
    where: {
      organizationId: orgId,
      ...(filters?.status ? { status: filters.status } : {}),
      ...(filters?.targetType ? { targetType: filters.targetType } : {}),
      ...(cursor && cursorDate
        ? {
            OR: [
              { createdAt: { lt: cursorDate } },
              { createdAt: cursorDate, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: pageSize + 1,
  });
  const logs = records.slice(0, pageSize);
  const last = logs.at(-1);
  const nextCursor =
    records.length > pageSize && last
      ? { id: last.id, createdAt: last.createdAt.toISOString() }
      : null;

  const userIds = logs
    .filter((log) => log.targetType === "user")
    .map((log) => log.targetId);
  const workerIds = logs
    .filter((log) => log.targetType === "worker")
    .map((log) => log.targetId);
  const siteIds = logs
    .map((log) => log.siteId)
    .filter((siteId): siteId is string => Boolean(siteId));

  const [users, workers, sites] = await Promise.all([
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [],
    workerIds.length
      ? prisma.workers.findMany({
          where: { id: { in: workerIds } },
          select: { id: true, name: true, surname: true },
        })
      : [],
    siteIds.length
      ? prisma.site.findMany({
          where: { id: { in: siteIds }, organizationId: orgId },
          select: { id: true, name: true },
        })
      : [],
  ]);

  const userNameById = new Map(
    users.map((target) => [
      target.id,
      [target.firstName, target.lastName].filter(Boolean).join(" ") ||
        target.email,
    ]),
  );
  const workerNameById = new Map(
    workers.map((target) => [
      target.id,
      [target.name, target.surname].filter(Boolean).join(" ") || target.id,
    ]),
  );
  const siteNameById = new Map(sites.map((site) => [site.id, site.name]));

  const rows = logs.map((log) => ({
    id: log.id,
    targetType: log.targetType,
    targetId: log.targetId,
    targetName:
      log.targetType === "user"
        ? (userNameById.get(log.targetId) ?? log.targetId)
        : (workerNameById.get(log.targetId) ?? log.targetId),
    siteName: log.siteId ? (siteNameById.get(log.siteId) ?? log.siteId) : null,
    localDate: log.localDate,
    timezone: log.timezone,
    scheduledHHmm: log.scheduledHHmm,
    source: log.source,
    status: log.status,
    reason: log.reason,
    recipientPhoneMasked: log.recipientPhoneMasked,
    metaMessageId: log.metaMessageId,
    metaStatus: log.metaStatus,
    errorMessage: log.errorMessage,
    sentAt: log.sentAt?.toISOString() ?? null,
    createdAt: log.createdAt.toISOString(),
  }));

  return { logs: rows, nextCursor };
}
