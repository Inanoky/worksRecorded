//All our server actions

"use server";

import { parseWithZod } from "@conform-to/zod";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import defaultConfigLV from "@/components/sitediary/configs/defaultConfigLV_27042026.json";
import {
  DEFAULT_CONSTRUCTION_QUANTITY_PROFILE_KEY,
  enableDefaultConstructionQuantityProfile,
} from "@/flows/default-construction/lib/quantity-plan-actual";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { getToastMessages } from "@/lib/dashboard-i18n";
import {
  isWeatherLocation,
  parseSiteArea,
  siteAreaCenter,
  siteMapLink,
} from "@/lib/site-location";
import { defaultProgram } from "@/lib/utils/DefaultProgram";
import { prisma } from "@/lib/utils/db";
import { requireInternationalPhoneForWhatsApp } from "@/lib/utils/phone/international-phone";
import { requireUser } from "@/lib/utils/requireUser";
import { stripe } from "@/lib/utils/stripe";
import { isSuperUserId } from "@/lib/utils/super-user";
import { SiteCreationSchema } from "@/lib/utils/zodSchemas";

export async function getOrganizationIdByUserId(
  userId: string,
): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { organizationId: true },
  });

  return user?.organizationId ?? null;
}

export async function orgCheck(userId: string, paramSiteId: string) {
  const site = await prisma.site.findFirst({
    where: isSuperUserId(userId)
      ? { id: paramSiteId }
      : {
          id: paramSiteId,
          organization: {
            users: {
              some: { id: userId },
            },
          },
        },
    select: { id: true, name: true, organizationId: true },
  });

  if (!site) {
    return false; // site not found or not in user's org
  }

  return site; // site exists and belongs to org
}

export async function getSiteOrganizationIdBySiteId(
  siteId: string,
): Promise<string | null> {
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { organizationId: true },
  });

  return site?.organizationId ?? null;
}

//Action to create a construction project

export async function CreateSiteAction(
  _prevState: unknown,
  formData: FormData,
) {
  const user = await requireUser();
  const org = await getOrganizationIdByUserId(user.id);

  const result = await createSite();
  if (result) {
    return result;
  }

  async function createSite() {
    const submission = await parseWithZod(formData, {
      schema: SiteCreationSchema(),

      async: true,
    });

    if (submission.status !== "success") {
      return submission.reply();
    }

    const [orgData, quantityProfileSite, fimaProfileSite] = org
      ? await Promise.all([
          prisma.organization.findUnique({
            where: { id: org },
            select: { orgLanguage: true },
          }),
          prisma.site.findFirst({
            where: {
              organizationId: org,
              siteDiaryRecordsMap: {
                path: [
                  "otherSettings",
                  DEFAULT_CONSTRUCTION_QUANTITY_PROFILE_KEY,
                  "enabled",
                ],
                equals: true,
              },
            },
            select: { id: true },
          }),
          prisma.site.findFirst({ where: { organizationId: org, siteDiaryRecordsMap: { path: ["otherSettings", "fimaCollaboration"], equals: true } }, select: { id: true } }),
        ])
      : [null, null, null];

    const baseSiteDiaryRecordsMap =
      orgData?.orgLanguage === "lv"
        ? structuredClone(defaultConfigLV)
        : structuredClone(defaultConfig);
    const siteDiaryRecordsMap = quantityProfileSite
      ? enableDefaultConstructionQuantityProfile(baseSiteDiaryRecordsMap)
      : baseSiteDiaryRecordsMap;

    if (fimaProfileSite) {
      const config = siteDiaryRecordsMap as Record<string, any>;
      config.otherSettings = { ...config.otherSettings, fimaCollaboration: true, fitDiaryTableToWidth: true };
    }

    await prisma.site.create({
      data: {
        description: submission.value.description,
        name: submission.value.name,
        subdirectory: submission.value.subdirectory,
        userId: user.id,
        organizationId: org,
        siteDiaryRecordsMap,
        sitediarysettings: {
          create: {
            userId: user.id,
            organizationId: org,
            // schema column is String? → store stringified JSON
            schema: JSON.stringify(defaultProgram),
            // fileUrl can remain null for now
          },
        },
      },
    });
  }
  return redirect("/dashboard/sites");
}

export async function UpdateImage(formData: FormData) {
  const user = await requireUser();
  const siteId = String(formData.get("siteId") ?? "");
  if (!siteId || !(await orgCheck(user.id, siteId))) {
    throw new Error("Project access denied");
  }

  await prisma.site.update({
    where: {
      id: siteId,
    },
    data: {
      imageUrl: formData.get("imageUrl") as string,
    },
  });

  return redirect(`/dashboard/sites`);
}

export async function DeleteSite(formData: FormData) {
  const user = await requireUser();
  const siteId = String(formData.get("siteId") ?? "");
  if (!siteId || !(await orgCheck(user.id, siteId))) {
    throw new Error("Project access denied");
  }

  await prisma.site.delete({
    where: {
      id: siteId,
    },
  });
  return redirect("/dashboard/sites");
}

export async function CreateSubscription() {
  const user = await requireUser();

  let stripeUserId = await prisma.user.findUnique({
    where: {
      id: user.id,
    },
    select: {
      customerId: true,
      email: true,
      firstName: true,
    },
  });

  if (!stripeUserId?.customerId) {
    const stripeCustomer = await stripe.customers.create({
      email: stripeUserId?.email,
      name: stripeUserId?.firstName,
    });
    stripeUserId = await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        customerId: stripeCustomer.id,
      },
    });
  }

  const session = await stripe.checkout.sessions.create({
    customer: stripeUserId.customerId as string,
    mode: "subscription",
    billing_address_collection: "auto",
    payment_method_types: ["card"],
    customer_update: {
      address: "auto",
      name: "auto",
    },
    success_url:
      process.env.NODE_ENV === "production"
        ? "https://buvconsult.com/dashboard/payment/success"
        : "http://localhost:3000/dashboard/payment/success",

    cancel_url:
      process.env.NODE_ENV === "production"
        ? "https://buvconsult.com/dashboard/payment/cancelled"
        : "http://localhost:3000/dashboard/payment/cancelled",

    line_items: [{ price: process.env.STRIPE_PRICE_ID, quantity: 1 }],
  });

  return redirect(session.url as string);
}

export async function updateSiteAction(formData: FormData) {
  const siteId = formData.get("siteId") as string;
  const name = (formData.get("name") as string)?.trim();
  const description = (formData.get("description") as string)?.trim();
  const subdirectory = (formData.get("subdirectory") as string)?.trim();
  const updatesGeofence = formData.has("geofencePolygon");
  const geofencePolygonRaw = String(formData.get("geofencePolygon") ?? "").trim();
  const geofencePolygon = geofencePolygonRaw
    ? parseSiteArea(geofencePolygonRaw)
    : null;
  const areaLocation = geofencePolygon ? siteAreaCenter(geofencePolygon) : null;
  if (geofencePolygonRaw && !areaLocation) {
    return { success: false, message: "Invalid geofence polygon format." };
  }
  let geofenceMapLink = formData.has("geofenceMapLink")
    ? String(formData.get("geofenceMapLink") ?? "")
    : undefined;
  if (updatesGeofence) {
    geofenceMapLink = areaLocation ? siteMapLink(areaLocation) : "";
  }
  const latitude = String(formData.get("weatherLatitude") ?? "").trim();
  const longitude = String(formData.get("weatherLongitude") ?? "").trim();
  const updatesWeatherLocation =
    formData.has("weatherLatitude") || formData.has("weatherLongitude");
  if (updatesWeatherLocation) {
    const decimal = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/;
    const point = {
      latitude: decimal.test(latitude)
        ? Number(latitude.replace(",", "."))
        : Number.NaN,
      longitude: decimal.test(longitude)
        ? Number(longitude.replace(",", "."))
        : Number.NaN,
    };
    if ((latitude || longitude) && !isWeatherLocation(point)) {
      return {
        success: false,
        message: "Norādiet platumu no −90 līdz 90 un garumu no −180 līdz 180.",
      };
    }
    geofenceMapLink = isWeatherLocation(point)
      ? siteMapLink(point)
      : areaLocation
        ? siteMapLink(areaLocation)
        : "";
  }

  console.log("[updateSiteAction] incoming payload", {
    siteId,
    hasName: Boolean(name),
    hasDescription: Boolean(description),
    hasSubdirectory: Boolean(subdirectory),
    geofencePolygonRawLength: geofencePolygonRaw.length,
    hasGeofenceMapLink: Boolean(geofenceMapLink),
  });

  if (!siteId || !name || !description || !subdirectory) {
    return { success: false, message: "Missing required fields" };
  }

  if (name.length > 50) {
    return { success: false, message: "Name must be 50 characters or fewer." };
  }

  if (description.length > 100) {
    return {
      success: false,
      message: "Description must be 100 characters or fewer.",
    };
  }

  if (subdirectory.length > 100) {
    return {
      success: false,
      message: "Subdirectory must be 100 characters or fewer.",
    };
  }

  try {
    const user = await requireUser();
    const site = await orgCheck(user.id, siteId);
    if (!site) {
      return { success: false, message: "Project access denied" };
    }
    if (updatesWeatherLocation) {
      const approval = await approvedActor(
        prisma,
        siteId,
        { kind: "user", id: user.id },
        site.organizationId ?? undefined,
      );
      if (!approval || approval.actor.role === "worker") {
        return { success: false, message: "Nav piekļuves projekta koordinātu labošanai." };
      }
    }
    await prisma.site.update({
      where: { id: siteId, organizationId: site.organizationId },
      data: {
        name,
        description,
        subdirectory,
        ...(updatesGeofence
          ? { geofencePolygon: geofencePolygon ?? Prisma.DbNull }
          : {}),
        ...(geofenceMapLink !== undefined ? { geofenceMapLink } : {}),
      },
    });

    console.log("[updateSiteAction] update success", { siteId });

    return { success: true };
  } catch (err: any) {
    return { success: false, message: err.message || "Update failed." };
  }
}

export async function getProjectNameBySiteId(
  siteId: string,
): Promise<string | null> {
  if (!siteId) return null;

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { name: true },
  });

  return site?.name ?? null;
}

export async function getUserEmailByUserId(
  userId: string,
): Promise<string | null> {
  if (!userId) return null;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });

  return user?.email ?? null;
}

export async function getOrganizationIdByWorkerId(
  workerId: string,
): Promise<string | null> {
  const worker = await prisma.workers.findUnique({
    where: { id: workerId },
    select: { organizationId: true },
  });
  return worker?.organizationId ?? null;
}

export async function saveUserPhone(formData: FormData) {
  const user = await requireUser();
  const language = await getOrganizationLanguageByUserId(user.id);
  const t = getToastMessages(language);
  const phone = requireInternationalPhoneForWhatsApp(
    String(formData.get("phone") ?? ""),
    t.internationalPhoneWithCountryCodeRequired,
  );

  await prisma.user.update({
    where: { id: user.id },
    data: {
      phone,
      role: "site manager",
    },
  });
}

export async function updateOrganizationLanguage(language: "en" | "lv") {
  const user = await requireUser();
  const organizationId = await getOrganizationIdByUserId(user.id);

  if (!organizationId) {
    return { ok: false, message: "Organization not found" };
  }

  const nextLanguage = language === "lv" ? "lv" : "en";

  await prisma.organization.update({
    where: { id: organizationId },
    data: { orgLanguage: nextLanguage },
  });

  return { ok: true };
}

export async function getOrganizationLanguageByUserId(userId: string) {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      organization: {
        select: {
          orgLanguage: true,
        },
      },
    },
  });

  return u?.organization?.orgLanguage ?? "en";
}

export async function getOrganizationLanguageByWorkerId(workerId: string) {
  const worker = await prisma.workers.findUnique({
    where: { id: workerId },
    select: {
      organization: {
        select: {
          orgLanguage: true,
        },
      },
    },
  });

  return worker?.organization?.orgLanguage ?? "en";
}
