"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound } from "next/navigation";

import { assignSbStommeFlow } from "@/flows/sbstomme-construction/pilot";
import { isSbStommePilotOrganization } from "@/flows/sbstomme-construction/scope";
import { getFlowModuleByKey } from "@/lib/flows/registry";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import {
  canAccessFlowConfigAdmin,
  getProductionFlowConfigByKey,
} from "@/lib/production-flow/config";
import { saveProductionFlowConfigOverride } from "@/lib/production-flow/config-server";
import {
  ensureTgemAccessDefaults,
  removeTgemUserAccessForOrganization,
} from "@/lib/tgem-invoice-approval/access";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function requireFlowConfigAdmin() {
  const user = await requireUser();
  const requestHeaders = await headers();
  if (
    !canAccessFlowConfigAdmin(
      user.id,
      requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"),
    )
  ) {
    notFound();
  }
  return user;
}

export type AssignFlowState = {
  ok: boolean;
  message: string;
} | null;

export type SwitchUserOrganizationState = {
  ok: boolean;
  message: string;
} | null;

export async function assignFlowToOrganizationAction(
  _previousState: AssignFlowState,
  formData: FormData,
): Promise<AssignFlowState> {
  const actor = await requireFlowConfigAdmin();

  try {
    const organizationId = String(formData.get("organizationId") ?? "").trim();
    const flowModuleKey = String(formData.get("flowModuleKey") ?? "").trim();
    if (!organizationId) throw new Error("Missing organization.");
    if (!flowModuleKey) throw new Error("Missing flow module.");

    const flowModule = getFlowModuleByKey(flowModuleKey);
    if (!flowModule) throw new Error("Unknown flow module.");
    if (
      flowModule.key === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION &&
      !isSbStommePilotOrganization(organizationId)
    ) {
      throw new Error(
        "SB Stomme piešķīrums ir pieejams Deivida organizācijā.",
      );
    }

    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true },
    });
    if (!organization) throw new Error("Organization not found.");

    if (flowModule.key === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION) {
      const siteIds = [
        ...new Set(
          formData
            .getAll("pilotSiteId")
            .map(String)
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ];
      const flows = await Promise.all(
        siteIds.map((siteId) =>
          resolveFlowModuleKeyForRuntime({ organizationId, siteId }),
        ),
      );
      if (
        flows.some(
          (flow) =>
            flow !== FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION &&
            flow !== FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION,
        )
      ) {
        throw new Error(
          "WhatsApp izmēģinājumam izvēlieties standarta būvniecības projektus.",
        );
      }
      const names = await prisma.$transaction(
        (tx) => assignSbStommeFlow(tx, organizationId, siteIds, actor.id),
        { isolationLevel: "Serializable" },
      );
      revalidatePath("/dashboard", "layout");
      return {
        ok: true,
        message: names.length
          ? `Darbu žurnāls ieslēgts visiem organizācijas projektiem. WhatsApp pilota projekti ir ${names.map((name) => `“${name}”`).join(", ")}.`
          : "Darbu žurnāls ieslēgts visiem organizācijas projektiem.",
      };
    }

    const restoredAssignment = await prisma.$transaction(async (tx) => {
      if (flowModule.key === FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION) {
        const previous = await tx.flowAssignment.findUnique({
          where: { organizationId },
        });
        if (
          previous?.enabled &&
          previous.flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION
        ) {
          await tx.flowAssignment.update({
            where: { organizationId },
            data: {
              flowModuleKey: FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION,
              enabled:
                previous.defaultConstructionProfile?.startsWith("default:") ??
                false,
              defaultConstructionProfile: null,
            },
          });
          return true;
        }
      }
      await tx.flowAssignment.upsert({
        where: { organizationId: organization.id },
        create: {
          organizationId: organization.id,
          flowModuleKey: flowModule.key,
          enabled: true,
        },
        update: { flowModuleKey: flowModule.key, enabled: true },
      });

      if (flowModule.key === FLOW_MODULE_KEYS.TGEM_INVOICE_APPROVAL) {
        await ensureTgemAccessDefaults(tx, {
          organizationId: organization.id,
          actorUserId: actor.id,
        });
      }
    });

    if (restoredAssignment) {
      revalidatePath("/dashboard", "layout");
      return {
        ok: true,
        message: "Organizācijai atjaunota iepriekšējā plūsma.",
      };
    }

    if (flowModule.productionConfigKey) {
      const baseFlow = getProductionFlowConfigByKey(flowModule.productionConfigKey);
      if (!baseFlow) throw new Error("Unknown production config for selected flow module.");

      const organizationSlug = slugify(organization.name) || organization.id.slice(0, 8);
      const key = `org-${organizationSlug}-${baseFlow.key}`;

      await saveProductionFlowConfigOverride(key, {
        baseFlowKey: baseFlow.key,
        flowModuleKey: flowModule.key,
        isDefault: false,
        enabled: true,
        organizationIds: [organization.id],
        siteIds: [],
        name: `${organization.name} ${flowModule.name}`,
        description: `Organization assignment for ${flowModule.name}.`,
      });
    }

    revalidatePath("/dashboard/admin/flow-configs");
    return {
      ok: true,
      message: `Assigned ${flowModule.name} to ${organization.name}.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Failed to save flow assignment.",
    };
  }
}

export async function switchUserOrganizationAction(
  _previousState: SwitchUserOrganizationState,
  formData: FormData,
): Promise<SwitchUserOrganizationState> {
  const actor = await requireFlowConfigAdmin();

  try {
    const userId = String(formData.get("userId") ?? "").trim();
    const organizationId = String(formData.get("organizationId") ?? "").trim();
    if (!userId) throw new Error("Missing user.");
    if (!organizationId) throw new Error("Missing new organization.");

    const [selectedUser, organization] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          organizationId: true,
          organization: { select: { name: true } },
        },
      }),
      prisma.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, name: true },
      }),
    ]);

    if (!selectedUser) throw new Error("User not found.");
    if (!organization) throw new Error("Organization not found.");
    if (selectedUser.organizationId === organization.id) {
      return {
        ok: false,
        message: `${selectedUser.email} already belongs to ${organization.name}.`,
      };
    }

    await prisma.$transaction(async (tx) => {
      if (selectedUser.organizationId) {
        await removeTgemUserAccessForOrganization(tx, {
          organizationId: selectedUser.organizationId,
          userId: selectedUser.id,
          actorUserId: actor.id,
        });
      }

      await tx.user.update({
        where: { id: selectedUser.id },
        data: {
          organizationId: organization.id,
          lastSelectedSiteIdforWhatsapp: null,
          siteManagerSelectIdforWhatsapp: null,
        },
      });

      await ensureTgemAccessDefaults(tx, {
        organizationId: organization.id,
        actorUserId: actor.id,
        userIds: [selectedUser.id],
      });
    });

    if (selectedUser.id === actor.id) revalidatePath("/dashboard", "layout");
    const previousOrganization = selectedUser.organization?.name ?? "no organization";
    const displayName =
      [selectedUser.firstName, selectedUser.lastName].filter(Boolean).join(" ") ||
      selectedUser.email;

    return {
      ok: true,
      message: `Moved ${displayName} from ${previousOrganization} to ${organization.name}.`,
    };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : "Failed to switch user organization.",
    };
  }
}
