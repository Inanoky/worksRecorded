"use server";
import { Prisma } from "@prisma/client";
import { diaryEditFields } from "@/flows/default-construction/lib/diary-edit-input";
import { recordDiaryHumanEdit } from "@/flows/default-construction/lib/diary-human-edit";
import { validateBisDiaryReferences } from "@/server/actions/bis-diary-references";
import { requireConstructionProjectAccess } from "@/flows/default-construction/backend/construction-project-access";
import { readConstructionDiarySnapshot, type ConstructionDiarySnapshotOptions } from "@/flows/default-construction/backend/construction-diary-snapshot";
import { readStoredState } from "@/flows/default-construction/backend/forma2-data-read";
import { BisDiarySyncCache, syncLinkedBisRecords } from "@/lib/bis/diary-record-sync";
import { buildDefaultConstructionDiaryConfig } from "@/flows/default-construction/lib/diary-config";
import { withFimaExampleSources } from "@/flows/default-construction/backend/fima-example-sources";
import type { FimaDiaryFilters } from "@/lib/fima/diary-filters";
import { buildFimaDiaryFilterWhere } from "@/flows/default-construction/backend/fima-diary-filters";
import { buildFimaDocumentKeywordWhere, findFimaDocumentRecordIds } from "@/flows/default-construction/backend/fima-document-search";
import { parseFimaDiaryNumber } from "@/lib/fima/diary-number";
import { parseDiaryRecordId } from "@/lib/site-diary/record-id";
import {
  constructionDiaryListSelect,
  mapConstructionDiaryListRecord,
  type ConstructionDiaryListRow,
} from "@/flows/default-construction/backend/diary-list-record";
import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import { readSbStommeDiaryCosts } from "@/flows/sbstomme-construction/diary-cost";
import { deviationDiaryLabel, deviationDiaryStatusLabels, parseDeviationNumber } from "@/flows/sbstomme-construction/deviation-copy";
import {
  deviationDiaryDate,
  deviationDiaryDateRange,
  deviationDiarySelect,
  mapDeviationDiaryRow,
  type SbStommeDiaryDeviation,
} from "@/flows/sbstomme-construction/deviation-diary-read";
import {
  compareDiaryPageItems,
  diaryDateOnlyRange,
  type DiaryPageSource,
  readCombinedDiaryPage,
} from "@/flows/sbstomme-construction/diary-register-read";
import { inspectionDiaryLabel } from "@/flows/sbstomme-construction/inspection-copy";
import { inspectionProblemOptions, parseInspectionNumber } from "@/flows/sbstomme-construction/inspection-fields";
import { inspectionDiarySelect, mapInspectionDiaryRow, type SbStommeDiaryInspection } from "@/flows/sbstomme-construction/inspection-diary-read";
import { appendDiaryEdit, readDiaryEditHistory } from "@/flows/sbstomme-construction/diary-edit-history";
import { deviationReporterId, diaryOwnWorkWhere, diaryPerson, parseDiaryPersonKey, readDiaryPeople } from "@/flows/sbstomme-construction/diary-person";
import { createSbStommeDiaryPositionLookup } from "@/flows/sbstomme-construction/diary-position-codes";
import {
  diaryMetadata,
  diaryRecordScope,
  diaryRecordVisibility,
  diaryReviewFields,
  diaryWorkTimeRange,
  isSubmittedDiaryWork,
  readSbStommeLegacyReview,
  type SbStommeLegacyReview,
} from "@/flows/sbstomme-construction/diary-record";
import { hasSbStommeAssignment } from "@/flows/sbstomme-construction/scope";
import type { WorkDiaryLabel } from "@/flows/sbstomme-construction/work-diary-analysis";
import {
  readSbStommeForma2WorkPlan,
  type SbStommeWorkPlan,
} from "@/flows/sbstomme-construction/work-plan";
import {
  sbStommePhotoAuthorSelect,
  withSbStommePhotoAuthor,
} from "@/flows/sbstomme-construction/photo-author";
import {
  ztcDiaryListSelect,
  mapZtcDiaryListRecord,
} from "@/flows/ztc-production/backend/diary-list-record";
import { revalidatePath } from "next/cache";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { deleteDiaryPhoto } from "@/lib/photos/delete-diary-photo";
import { getSitePhotoContext, getSitePhotoStore, getUserPhotoStore, photoStoreForFlow } from "@/lib/photos/flow-photo-store";
import { loadZtcSiteConfiguration, saveZtcSiteConfiguration } from "@/flows/ztc-production/backend/site-configuration";
import { ensureDiaryPhotoAttachments, ensureDiaryPhotoAttachmentsById } from "@/lib/photos/diary-photo-attachments";
import { diaryDayPhotoWhere } from "@/lib/photos/diary-day-photo-where";
import { auditZtcMutation } from "@/flows/ztc-production/lib/ztc-record-audit";
import { getDiarySourcePhotoUrls } from "@/flows/default-construction/backend/diary-photo-source";
import { prepareDiaryReviewScope } from "@/flows/default-construction/backend/diary-review-queue";
import { diaryReviewSourceMetadata } from "@/flows/default-construction/lib/diary-review-pilot";
import { hasInlineDiaryPhotos, LIMENI_ORGANIZATION_ID } from "@/flows/default-construction/lib/diary-photos";
import { dateSchema, plannerToday } from "@/flows/default-construction/planner/model";
import { weatherLocationFromAddress } from "@/lib/site-diary/weather-address-register";
import {
  fetchSiteWeatherDay,
  isWeatherLocation,
  projectWeatherAddress,
  siteWeatherMapLocation,
  type WeatherCoordinates,
} from "@/lib/site-diary/site-day-weather";

import { inspect } from "node:util";
import defaultConfig from "@/components/sitediary/configs/defaultConfig.json";
import ztcSiteDiaryRecordsMap from "@/components/sitediary/configs/ZTC/siteDiaryRecordsMap.json";
import { syncDefaultConstructionForma2WorkAssignments } from "@/flows/default-construction/backend/forma2-analytics-actions";
import {
  DEFAULT_CONSTRUCTION_ACTUAL_QUANTITY_FIELD,
  hasDefaultConstructionQuantityProfile,
  normalizeActualQuantityForStorage,
  parseDefaultConstructionQuantity,
} from "@/flows/default-construction/lib/quantity-plan-actual";
import { getProdevBisWorkDescription } from "@/lib/bis/work-description";
import { isProdevOrganization } from "@/lib/branding/prodev";
import { readProdevBisReview } from "@/lib/site-diary/prodev-bis-review";
import {
  readProdevBisMaterialReceiptLink,
  readProdevBisWorkLink,
  readProdevMaterialDeliveryDraft,
} from "@/lib/site-diary/prodev-bis-work-link";
import {
  createDefaultConstructionDiaryUnitResolver,
  getDefaultConstructionDiaryLocations,
  setDefaultConstructionWorkDropdownOptions,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { reconcileDiaryQuantityUnit } from "@/flows/default-construction/lib/diary-quantity-units";
import {
  type ZtcRateProject,
  ztcRowMatchesConfiguredWorkFilter,
} from "@/flows/ztc-production/lib/ztc-rate-resolver";
import { buildZtcNotCancelledWhere } from "@/flows/ztc-production/lib/ztc-session-markers";
import { createPerfTrace } from "@/lib/observability/perf";
import {
  PHOTO_MEDIA_PURPOSE_SITE_DIARY,
  PHOTO_MEDIA_PURPOSE_WAREHOUSE_INVOICE,
  siteDiaryPhotoPurposeWhere,
} from "@/lib/photos/media-purpose";
import { isZtcProductionFlowRuntime } from "@/lib/production-flow/runtime-server";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import { resolvePersistableAudioUrl } from "@/lib/utils/uploadthing-file-url";
import {
  getBisBaseUrl,
  requireBisAccessTokenForSite,
} from "@/server/actions/BIS/service";
import { bisFetch } from "@/server/actions/BIS/TestBisEnv/relay";
import type {
  Args,
  GetPhotosByDateArgs,
  SavePhotoArgs,
} from "@/server/actions/types";
import {
  consumeWhatsappAudioSourceContext,
  getWhatsappSourceContext,
} from "@/server/ai-flows/agents/whatsapp-agent/whatsappSourceContext";
import {
  getOrganizationIdByUserId,
  getOrganizationIdByWorkerId,
  orgCheck,
} from "./shared-actions";
import { getUserFullNameById, getWorkerFullNameById } from "./whatsapp-actions";

type SiteDiaryFlowHint = {
  flowId?: "default" | "ztc" | "tgem" | string | null;
  dateFrom?: string | Date | null;
  dateTo?: string | Date | null;
};

type SiteDiaryCopyTarget = {
  id: string;
  name: string;
  description: string | null;
  subdirectory: string | null;
};

async function shouldUseZtcRecordsForSite(
  siteId?: string | null,
  hint?: SiteDiaryFlowHint,
) {
  if (!siteId) return false;
  if (hint?.flowId === "ztc") return true;
  if (hint?.flowId) return false;

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { organizationId: true },
  });

  return isZtcProductionFlowRuntime({
    organizationId: site?.organizationId ?? null,
    siteId,
  });
}

function assertNormalSiteDiaryCopy(options?: SiteDiaryFlowHint) {
  if (options?.flowId === "ztc") {
    throw new Error(
      "Copying ZTC site diary records to another project is not supported.",
    );
  }
}

async function assertNormalSiteDiaryCopyForSite(
  siteId: string,
  options?: SiteDiaryFlowHint,
) {
  assertNormalSiteDiaryCopy(options);
  if (await shouldUseZtcRecordsForSite(siteId, options)) {
    throw new Error(
      "Copying ZTC site diary records to another project is not supported.",
    );
  }
}

function extractBisUrlDebug(url: string) {
  try {
    const parsed = new URL(url);
    return {
      fullUrl: parsed.toString(),
      path: parsed.pathname,
      queryParams: Object.fromEntries(parsed.searchParams.entries()),
    };
  } catch {
    return {
      fullUrl: url,
      path: null,
      queryParams: {},
    };
  }
}

function shouldLogVerboseBisApi() {
  return process.env.BIS_VERBOSE_LOGS === "true";
}

function logBisRequest(
  label: string,
  method: string,
  url: string,
  body?: unknown,
) {
  if (!shouldLogVerboseBisApi()) return;

  const urlDebug = extractBisUrlDebug(url);
  const requestLog = {
    method,
    ...urlDebug,
    body: body ?? null,
  };

  console.log(
    `[BIS request] ${label} ${inspect(requestLog, { depth: null, colors: false, compact: false })}`,
  );
}

function logBisJsonRequest(
  label: string,
  method: "POST" | "PATCH",
  url: string,
  body: unknown,
) {
  logBisRequest(label, method, url, body);
}

function logBisGetRequest(label: string, url: string) {
  logBisRequest(label, "GET", url);
}

function formatOriginalUserComment(
  originalUserComment?: string,
  fullName?: string | null,
) {
  const normalizedComment = originalUserComment?.trim();
  const normalizedFullName = fullName?.trim();

  if (!normalizedComment) return undefined;
  if (!normalizedFullName) return normalizedComment;

  if (normalizedComment.startsWith(`${normalizedFullName} :`)) {
    return normalizedComment;
  }

  return `${normalizedFullName} : ${normalizedComment}`;
}

function toNullableNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const numberValue = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
}

function actualQuantityForStorage(
  row: Record<string, any>,
  quantityProfileEnabled: boolean,
) {
  const value = row[DEFAULT_CONSTRUCTION_ACTUAL_QUANTITY_FIELD];
  if (!quantityProfileEnabled) return value || undefined;
  return normalizeActualQuantityForStorage(value) ?? undefined;
}

const savedSiteDiaryRecordSelect = {
  id: true,
  siteId: true,
  userId: true,
  workerId: true,
  Date: true,
  Location: true,
  Location_Custom_1: true,
  Location_Custom_2: true,
  Works: true,
  Works_Custom_1: true,
  Works_Custom_2: true,
  Comments: true,
  Comments_Custom_1: true,
  Comments_Custom_2: true,
  originalUserComment: true,
  originalAudioUrl: true,
  Units: true,
  Amounts: true,
  WorkersInvolved: true,
  TimeInvolved: true,
  evalMetadata: true,
  createdAt: true,
} as const;

const numericSiteDiaryFields = [
  "Amounts",
  "WorkersInvolved",
  "TimeInvolved",
] as const;
const meaningfulSiteDiaryTextFields = [
  "Location",
  "Location_Custom_1",
  "Location_Custom_2",
  "Works",
  "Works_Custom_1",
  "Works_Custom_2",
  "Comments",
  "Comments_Custom_1",
  "Comments_Custom_2",
] as const;

type NumericSiteDiaryField = (typeof numericSiteDiaryFields)[number];
type NormalizedSiteDiaryInsertRow = Record<string, any> &
  Record<NumericSiteDiaryField, number | null>;
type SavedSiteDiaryRecordForIntegrity = Record<string, any> &
  Record<NumericSiteDiaryField, number | null>;

function hasMeaningfulSiteDiaryContent(row: unknown) {
  if (!row || typeof row !== "object" || Array.isArray(row)) return false;
  const record = row as Record<string, unknown>;

  const hasTextContent = meaningfulSiteDiaryTextFields.some((field) => {
    const value = record[field];
    return typeof value === "string" && value.trim().length > 0;
  });

  return (
    hasTextContent ||
    numericSiteDiaryFields.some(
      (field) => toNullableNumber(record[field]) !== null,
    )
  );
}

function numbersMatch(expected: number, actual: unknown) {
  return (
    typeof actual === "number" &&
    Number.isFinite(actual) &&
    Math.abs(actual - expected) < 0.01
  );
}

function findNumericPersistenceMismatch(
  expected: NormalizedSiteDiaryInsertRow,
  actual: SavedSiteDiaryRecordForIntegrity,
) {
  return numericSiteDiaryFields.find((field) => {
    const expectedValue = expected[field];
    if (expectedValue === null) return false;
    return !numbersMatch(expectedValue, actual[field]);
  });
}

function numericRepairData(row: NormalizedSiteDiaryInsertRow) {
  return Object.fromEntries(
    numericSiteDiaryFields.map((field) => [field, row[field]]),
  );
}

function getCreatorNameFromOriginalComment(
  originalUserComment?: string | null,
) {
  const match = originalUserComment?.trim().match(/^(.+?)\s+:\s+/);
  return match?.[1]?.trim() ?? "";
}

//-------Loading config------------------------------

export async function getConfig(
  siteId: string,
  options: SiteDiaryFlowHint = {},
) {
  const useZtcConfig = await shouldUseZtcRecordsForSite(siteId, options);
  const clientConfig = useZtcConfig ? await loadZtcSiteConfiguration(siteId) : await prisma.site.findUnique({
    where: {
      id: siteId,
    },
    select: {
      siteDiaryRecordsMap: true,
      organizationId: true,
      bisCaseNumber: true,
      bisCaseId: true,
      organization: { select: { name: true } },
    },
  });

  if (useZtcConfig) {
    const baseMap = structuredClone(
      ztcSiteDiaryRecordsMap as Record<string, any>,
    );
    const savedMap =
      clientConfig?.siteDiaryRecordsMap &&
      typeof clientConfig.siteDiaryRecordsMap === "object"
        ? (clientConfig.siteDiaryRecordsMap as Record<string, any>)
        : null;

    if (!savedMap) return baseMap;

    baseMap.otherSettings = {
      ...(baseMap.otherSettings ?? {}),
      ...(savedMap.otherSettings && typeof savedMap.otherSettings === "object"
        ? savedMap.otherSettings
        : {}),
    };

    for (const [fieldKey, fieldConfig] of Object.entries(savedMap)) {
      if (
        fieldConfig &&
        typeof fieldConfig === "object" &&
        "DropDownOptions" in fieldConfig &&
        baseMap[fieldKey]
      ) {
        baseMap[fieldKey] = {
          ...baseMap[fieldKey],
          DropDownOptions: (fieldConfig as Record<string, any>).DropDownOptions,
        };
      }
    }

    return baseMap;
  }

  if (!clientConfig) return null;
  return buildDefaultConstructionDiaryConfig({
    ...clientConfig,
    organizationName: "organization" in clientConfig ? clientConfig.organization?.name : null,
  });
}

export async function updateSiteDiaryDropdownOptions(args: {
  siteId: string;
  fieldKey: string;
  options: string[];
}) {
  const user = await requireUser();
  await orgCheck(user.id, args.siteId);
  const useZtcConfig = await shouldUseZtcRecordsForSite(args.siteId);

  const site = useZtcConfig ? await loadZtcSiteConfiguration(args.siteId) : await prisma.site.findUnique({
    where: { id: args.siteId },
    select: { siteDiaryRecordsMap: true },
  });

  if (!site) throw new Error("Site not found");

  const fallbackMap = useZtcConfig ? ztcSiteDiaryRecordsMap : defaultConfig;

  const currentMap =
    site.siteDiaryRecordsMap && typeof site.siteDiaryRecordsMap === "object"
      ? structuredClone(site.siteDiaryRecordsMap as Record<string, any>)
      : structuredClone(fallbackMap as Record<string, any>);

  const normalizedOptions = Array.from(
    new Set(args.options.map((option) => option.trim()).filter(Boolean)),
  );
  const maxOptionLength = useZtcConfig ? 50 : 200;
  if (normalizedOptions.some((option) => option.length > maxOptionLength)) {
    throw new Error(
      `Each option must be ${maxOptionLength} characters or less`,
    );
  }

  const fallbackFieldConfig = (fallbackMap as Record<string, any>)?.[
    args.fieldKey
  ] ?? {
    Type: "dropdown",
    DisplayName: args.fieldKey,
  };

  if (!useZtcConfig && args.fieldKey === "Works") {
    setDefaultConstructionWorkDropdownOptions(currentMap, normalizedOptions);
  } else {
    const nextDropdownOptions = Object.fromEntries(
      normalizedOptions.map((option) => [option, option]),
    );
    currentMap[args.fieldKey] = {
      ...(currentMap[args.fieldKey] ?? fallbackFieldConfig),
      DropDownOptions: nextDropdownOptions,
    };
  }

  if (useZtcConfig) {
    await saveZtcSiteConfiguration(args.siteId, currentMap);
  } else {
    await prisma.site.update({ where: { id: args.siteId }, data: { siteDiaryRecordsMap: currentMap } });
  }

  return { ok: true, options: normalizedOptions };
}

type WeatherHourRow = {
  hour: number;
  temperatureC: number | null;
  windSpeedMs: number | null;
  precipitationMm: number | null;
};

type BisWeatherSummary = {
  averageTemperatureC: number | null;
  hadPrecipitation: boolean;
  weatherConditionsLv: string;
};

type WeatherKind =
  "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm" | "mixed";

function resolveWeatherKindFromCode(
  code: number | null,
  hadPrecipitation: boolean,
): WeatherKind {
  if (code == null || !Number.isFinite(code)) {
    return hadPrecipitation ? "rain" : "mixed";
  }

  if ([95, 96, 99].includes(code)) return "storm";
  if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code))
    return "rain";
  if ([45, 48].includes(code)) return "fog";
  if ([0, 1].includes(code)) return "clear";
  if ([2, 3].includes(code)) return "cloudy";
  return hadPrecipitation ? "rain" : "mixed";
}

function resolveWindAdjective(
  avgWindMs: number | null,
): "viegls" | "mērens" | "stiprs" | null {
  if (avgWindMs == null || !Number.isFinite(avgWindMs)) return null;
  if (avgWindMs >= 10) return "stiprs";
  if (avgWindMs >= 6) return "mērens";
  if (avgWindMs >= 3) return "viegls";
  return null;
}

function resolvePrecipitationAdjective(
  maxPrecipMm: number,
): "neliels" | "mērens" | "stiprs" {
  if (maxPrecipMm >= 4) return "stiprs";
  if (maxPrecipMm >= 1) return "mērens";
  return "neliels";
}

function buildLatvianWeatherConditions(args: {
  weatherKind: WeatherKind;
  hadPrecipitation: boolean;
  avgWindMs: number | null;
  maxPrecipMm: number;
}): string {
  const windAdj = resolveWindAdjective(args.avgWindMs);
  const precipAdj = resolvePrecipitationAdjective(args.maxPrecipMm);

  switch (args.weatherKind) {
    case "storm":
      return windAdj ? `Negaiss un ${windAdj} vējš` : "Negaiss ar nokrišņiem";
    case "snow":
      return windAdj ? `Sniegs un ${windAdj} vējš` : "Sniegs un mākoņains";
    case "rain":
      return windAdj
        ? `${precipAdj} lietus, ${windAdj} vējš`
        : `${precipAdj} lietus, mākoņains`;
    case "fog":
      return windAdj ? `Miglains un ${windAdj} vējš` : "Miglains un mākoņains";
    case "clear":
      return windAdj ? `Skaidrs un ${windAdj} vējš` : "Skaidrs un bezvējš";
    case "cloudy":
      if (args.hadPrecipitation) {
        return windAdj
          ? `${precipAdj} lietus, ${windAdj} vējš`
          : `${precipAdj} lietus, mākoņains`;
      }
      return windAdj ? `Mākoņains un ${windAdj} vējš` : "Mākoņains un mierīgs";
    default:
      if (args.hadPrecipitation) {
        return windAdj
          ? `${precipAdj} lietus, ${windAdj} vējš`
          : `${precipAdj} lietus, mākoņains`;
      }
      return windAdj
        ? `Mainīgs laiks un ${windAdj} vējš`
        : "Mainīgs dienas laiks";
  }
}
function getWorkingDayHoursForBis(
  dayISO: string,
  hours: WeatherHourRow[],
): WeatherHourRow[] {
  const now = new Date();
  const todayISO = now.toISOString().slice(0, 10);
  const currentUtcHour = now.getUTCHours();
  const maxHour = dayISO === todayISO ? Math.min(18, currentUtcHour) : 18;

  if (maxHour < 8) return [];

  return hours.filter((row) => row.hour >= 8 && row.hour <= maxHour);
}

async function getBisWeatherSummaryForSiteDay(
  siteId: string,
  dayISO: string,
): Promise<BisWeatherSummary | null> {
  console.log("[BIS weather] summary: start", { siteId, dayISO });

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { geofencePolygon: true },
  });

  if (!site?.geofencePolygon) {
    console.warn("[BIS weather] summary: geofence missing, skip weather", {
      siteId,
    });
    return null;
  }

  const center = computePolygonCentroid(site.geofencePolygon);
  if (!center) {
    console.warn("[BIS weather] summary: centroid could not be computed", {
      siteId,
    });
    return null;
  }

  console.log("[BIS weather] summary: centroid", { siteId, center });

  const todayISO = new Date().toISOString().slice(0, 10);
  const baseUrl =
    dayISO <= todayISO
      ? "https://archive-api.open-meteo.com/v1/archive"
      : "https://api.open-meteo.com/v1/forecast";

  const params = new URLSearchParams({
    latitude: center.latitude.toString(),
    longitude: center.longitude.toString(),
    start_date: dayISO,
    end_date: dayISO,
    timezone: "UTC",
    hourly: "temperature_2m,wind_speed_10m,precipitation,weather_code",
  });

  const weatherUrl = `${baseUrl}?${params.toString()}`;
  console.log("[BIS weather] summary: fetching provider", {
    siteId,
    dayISO,
    weatherUrl,
  });
  const response = await fetch(weatherUrl, { cache: "no-store" });
  if (!response.ok) {
    console.error("[BIS weather] summary: provider request failed", {
      siteId,
      dayISO,
      status: response.status,
      statusText: response.statusText,
    });
    throw new Error("Failed to fetch weather from provider.");
  }

  const payload = await response.json();
  const hourly = payload?.hourly ?? {};
  const times: string[] = Array.isArray(hourly.time) ? hourly.time : [];
  const temperatures: Array<number | null> = Array.isArray(
    hourly.temperature_2m,
  )
    ? hourly.temperature_2m
    : [];
  const windSpeeds: Array<number | null> = Array.isArray(hourly.wind_speed_10m)
    ? hourly.wind_speed_10m
    : [];
  const precipitation: Array<number | null> = Array.isArray(
    hourly.precipitation,
  )
    ? hourly.precipitation
    : [];
  const weatherCodes: Array<number | null> = Array.isArray(hourly.weather_code)
    ? hourly.weather_code
    : [];

  const hours: WeatherHourRow[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const timestamp = times[i];
    if (typeof timestamp !== "string") continue;
    const hour = Number(timestamp.slice(11, 13));
    if (!Number.isFinite(hour)) continue;

    hours.push({
      hour,
      temperatureC: temperatures[i] == null ? null : Number(temperatures[i]),
      windSpeedMs: windSpeeds[i] == null ? null : Number(windSpeeds[i]),
      precipitationMm:
        precipitation[i] == null ? null : Number(precipitation[i]),
    });
  }

  const workingHours = getWorkingDayHoursForBis(dayISO, hours);

  if (!workingHours.length) {
    console.warn("[BIS weather] summary: no working-hour rows", {
      siteId,
      dayISO,
      totalRows: hours.length,
    });
    return {
      averageTemperatureC: null,
      hadPrecipitation: false,
      weatherConditionsLv: "Mainīgs dienas laiks",
    };
  }

  const temps = workingHours
    .map((row) => row.temperatureC)
    .filter(
      (value): value is number => value != null && Number.isFinite(value),
    );

  const averageTemperatureC = temps.length
    ? Number(
        (temps.reduce((sum, value) => sum + value, 0) / temps.length).toFixed(
          1,
        ),
      )
    : null;

  const windValues = workingHours
    .map((row) => row.windSpeedMs)
    .filter(
      (value): value is number => value != null && Number.isFinite(value),
    );
  const avgWindMs = windValues.length
    ? Number(
        (
          windValues.reduce((sum, value) => sum + value, 0) / windValues.length
        ).toFixed(1),
      )
    : null;

  const precipValues = workingHours
    .map((row) => row.precipitationMm)
    .filter(
      (value): value is number =>
        value != null && Number.isFinite(value) && value > 0,
    );
  const maxPrecipMm = precipValues.length ? Math.max(...precipValues) : 0;
  const hadPrecipitation = maxPrecipMm > 0;

  const codeCounts = new Map<number, number>();
  for (const code of weatherCodes) {
    if (code == null || !Number.isFinite(Number(code))) continue;
    const key = Number(code);
    codeCounts.set(key, (codeCounts.get(key) ?? 0) + 1);
  }
  const dominantWeatherCode = codeCounts.size
    ? [...codeCounts.entries()].sort((a, b) => b[1] - a[1])[0][0]
    : null;
  const weatherKind = resolveWeatherKindFromCode(
    dominantWeatherCode,
    hadPrecipitation,
  );
  const weatherConditionsLv = buildLatvianWeatherConditions({
    weatherKind,
    hadPrecipitation,
    avgWindMs,
    maxPrecipMm,
  });

  console.log("[BIS weather] summary: computed", {
    siteId,
    dayISO,
    totalRows: hours.length,
    workingRows: workingHours.length,
    averageTemperatureC,
    hadPrecipitation,
    avgWindMs,
    maxPrecipMm,
    dominantWeatherCode,
    weatherKind,
    weatherConditionsLv,
  });

  return {
    averageTemperatureC,
    hadPrecipitation,
    weatherConditionsLv,
  };
}

const RECENT_WEATHER_STALE_MS = 2 * 60 * 60 * 1000;

function parseDateKey(dayISO: string): string {
  const normalized = String(dayISO ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error("Invalid day format. Expected YYYY-MM-DD.");
  }
  return normalized;
}

function extractGeoPoints(input: unknown): Array<[number, number]> {
  const points: Array<[number, number]> = [];

  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      if (
        node.length >= 2 &&
        typeof node[0] === "number" &&
        typeof node[1] === "number"
      ) {
        points.push([node[0], node[1]]);
        return;
      }
      for (const child of node) {
        visit(child);
      }
      return;
    }
    if (typeof node === "object") {
      const rec = node as Record<string, unknown>;
      const lngCandidate =
        typeof rec.lng === "number"
          ? rec.lng
          : typeof rec.lon === "number"
            ? rec.lon
            : typeof rec.longitude === "number"
              ? rec.longitude
              : null;
      const latCandidate =
        typeof rec.lat === "number"
          ? rec.lat
          : typeof rec.latitude === "number"
            ? rec.latitude
            : null;
      if (lngCandidate !== null && latCandidate !== null) {
        points.push([lngCandidate, latCandidate]);
      }
      visit(rec.coordinates);
      if (Array.isArray(rec.features)) visit(rec.features);
      if (rec.geometry) visit(rec.geometry);
    }
  };

  visit(input);
  return points;
}

function computePolygonCentroid(
  geoJson: unknown,
): { latitude: number; longitude: number } | null {
  console.log("[weather] computePolygonCentroid: start", {
    inputType: typeof geoJson,
    isArray: Array.isArray(geoJson),
  });

  const rings: Array<Array<[number, number]>> = [];

  const visit = (node: unknown) => {
    if (!node) return;
    if (Array.isArray(node)) {
      if (
        node.length >= 3 &&
        Array.isArray(node[0]) &&
        node[0].length >= 2 &&
        typeof node[0][0] === "number" &&
        typeof node[0][1] === "number"
      ) {
        const ring = (node as unknown[])
          .map((p) =>
            Array.isArray(p)
              ? ([Number(p[0]), Number(p[1])] as [number, number])
              : null,
          )
          .filter((p): p is [number, number] =>
            Boolean(p && Number.isFinite(p[0]) && Number.isFinite(p[1])),
          );
        if (ring.length >= 3) rings.push(ring);
        return;
      }
      if (
        node.length >= 3 &&
        typeof node[0] === "object" &&
        node[0] !== null &&
        (("lat" in (node[0] as Record<string, unknown>) &&
          "lng" in (node[0] as Record<string, unknown>)) ||
          ("latitude" in (node[0] as Record<string, unknown>) &&
            "longitude" in (node[0] as Record<string, unknown>)))
      ) {
        const ring = (node as Array<Record<string, unknown>>)
          .map((p) => {
            const lat =
              typeof p.lat === "number"
                ? p.lat
                : typeof p.latitude === "number"
                  ? p.latitude
                  : null;
            const lng =
              typeof p.lng === "number"
                ? p.lng
                : typeof p.longitude === "number"
                  ? p.longitude
                  : null;
            return lat !== null && lng !== null
              ? ([lng, lat] as [number, number])
              : null;
          })
          .filter((p): p is [number, number] => Boolean(p));
        if (ring.length >= 3) rings.push(ring);
        return;
      }
      for (const child of node) visit(child);
      return;
    }
    if (typeof node === "object") {
      const rec = node as Record<string, unknown>;
      visit(rec.coordinates);
      visit(rec.geometry);
      visit(rec.features);
    }
  };

  visit(geoJson);
  console.log("[weather] computePolygonCentroid: rings extracted", {
    ringsCount: rings.length,
    firstRingPoints: rings[0]?.length ?? 0,
  });

  if (!rings.length) {
    const points = extractGeoPoints(geoJson);
    console.warn(
      "[weather] computePolygonCentroid: no rings, fallback to points",
      {
        pointsCount: points.length,
      },
    );
    if (!points.length) {
      console.error(
        "[weather] computePolygonCentroid: failed - no valid points in geofencePolygon",
      );
      return null;
    }
    const lon = points.reduce((s, [x]) => s + x, 0) / points.length;
    const lat = points.reduce((s, [, y]) => s + y, 0) / points.length;
    console.log("[weather] computePolygonCentroid: fallback centroid", {
      latitude: lat,
      longitude: lon,
    });
    return {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lon.toFixed(6)),
    };
  }

  let areaSum = 0;
  let cxSum = 0;
  let cySum = 0;

  for (const ring of rings) {
    let a = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < ring.length; i += 1) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % ring.length];
      const cross = x1 * y2 - x2 * y1;
      a += cross;
      cx += (x1 + x2) * cross;
      cy += (y1 + y2) * cross;
    }
    a *= 0.5;
    if (!a) continue;
    areaSum += a;
    cxSum += (cx / (6 * a)) * Math.abs(a);
    cySum += (cy / (6 * a)) * Math.abs(a);
  }

  if (!areaSum) {
    console.warn(
      "[weather] computePolygonCentroid: zero area, fallback to flat point average",
    );
    const points = rings.flat();
    const lon = points.reduce((s, [x]) => s + x, 0) / points.length;
    const lat = points.reduce((s, [, y]) => s + y, 0) / points.length;
    console.log(
      "[weather] computePolygonCentroid: zero-area fallback centroid",
      {
        latitude: lat,
        longitude: lon,
        pointsCount: points.length,
      },
    );
    return {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lon.toFixed(6)),
    };
  }

  const totalAbsArea = rings.reduce((sum, ring) => {
    let area = 0;
    for (let i = 0; i < ring.length; i += 1) {
      const [x1, y1] = ring[i];
      const [x2, y2] = ring[(i + 1) % ring.length];
      area += x1 * y2 - x2 * y1;
    }
    return sum + Math.abs(area * 0.5);
  }, 0);

  const longitude = cxSum / totalAbsArea;
  const latitude = cySum / totalAbsArea;

  console.log("[weather] computePolygonCentroid: centroid computed", {
    latitude,
    longitude,
    totalAbsArea,
  });

  return {
    latitude: Number(latitude.toFixed(6)),
    longitude: Number(longitude.toFixed(6)),
  };
}

async function getStoredSiteWeatherRows(
  siteId: string,
  dayISO: string,
): Promise<WeatherHourRow[]> {
  const rows = await prisma.$queryRawUnsafe<
    Array<{
      hour: number;
      temperatureC: number | null;
      windSpeedMs: number | null;
      precipitationMm: number | null;
    }>
  >(
    `SELECT "hour", "temperatureC", "windSpeedMs", "precipitationMm"
     FROM "public"."SiteWeatherHourly"
     WHERE "siteId" = $1 AND "weatherDate" = $2::date
     ORDER BY "hour" ASC`,
    siteId,
    dayISO,
  );

  return rows.map((row) => ({
    hour: Number(row.hour),
    temperatureC: row.temperatureC == null ? null : Number(row.temperatureC),
    windSpeedMs: row.windSpeedMs == null ? null : Number(row.windSpeedMs),
    precipitationMm:
      row.precipitationMm == null ? null : Number(row.precipitationMm),
  }));
}

function toDayISOFromDate(
  value: Date | string | null | undefined,
): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function toLocalDayISOFromDate(
  value: Date | string | null | undefined,
): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isRecentDay(dayISO: string): boolean {
  const now = new Date();
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const day = new Date(`${dayISO}T00:00:00.000Z`);
  if (Number.isNaN(day.getTime())) return false;
  const diffDays = Math.floor(
    (today.getTime() - day.getTime()) / (24 * 60 * 60 * 1000),
  );
  return diffDays <= 1;
}

async function getLatestWeatherUpdateAt(
  siteId: string,
  dayISO: string,
): Promise<Date | null> {
  const rows = await prisma.$queryRawUnsafe<Array<{ updatedAt: Date }>>(
    `SELECT MAX("updatedAt") AS "updatedAt"
     FROM "public"."SiteWeatherHourly"
     WHERE "siteId" = $1 AND "weatherDate" = $2::date`,
    siteId,
    dayISO,
  );

  return rows?.[0]?.updatedAt ? new Date(rows[0].updatedAt) : null;
}

async function fetchAndStoreSiteWeather(args: {
  siteId: string;
  dayISO: string;
  latitude: number;
  longitude: number;
  organizationId?: string | null;
}): Promise<WeatherHourRow[]> {
  const { siteId, dayISO, latitude, longitude, organizationId } = args;

  const now = new Date();
  const todayISO = now.toISOString().slice(0, 10);
  const isPastOrToday = dayISO <= todayISO;
  const isForecast = dayISO > todayISO;
  const baseUrl = isPastOrToday
    ? "https://archive-api.open-meteo.com/v1/archive"
    : "https://api.open-meteo.com/v1/forecast";

  const params = new URLSearchParams({
    latitude: latitude.toString(),
    longitude: longitude.toString(),
    start_date: dayISO,
    end_date: dayISO,
    timezone: "UTC",
    hourly: "temperature_2m,wind_speed_10m,precipitation",
  });

  const weatherUrl = `${baseUrl}?${params.toString()}`;
  console.log("[weather] getSiteDayWeather: fetching provider", {
    siteId,
    dayISO,
    weatherUrl,
  });
  const response = await fetch(weatherUrl, { cache: "no-store" });
  if (!response.ok) {
    console.error("[weather] getSiteDayWeather: provider request failed", {
      siteId,
      dayISO,
      status: response.status,
      statusText: response.statusText,
    });
    throw new Error("Failed to fetch weather from provider.");
  }

  const payload = await response.json();
  const hourly = payload?.hourly ?? {};
  const times: string[] = Array.isArray(hourly.time) ? hourly.time : [];
  const temperatures: Array<number | null> = Array.isArray(
    hourly.temperature_2m,
  )
    ? hourly.temperature_2m
    : [];
  const windSpeeds: Array<number | null> = Array.isArray(hourly.wind_speed_10m)
    ? hourly.wind_speed_10m
    : [];
  const precipitation: Array<number | null> = Array.isArray(
    hourly.precipitation,
  )
    ? hourly.precipitation
    : [];

  const results: WeatherHourRow[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const timestamp = times[i];
    if (typeof timestamp !== "string") continue;
    const hourPart = timestamp.slice(11, 13);
    const hour = Number(hourPart);
    if (!Number.isFinite(hour)) continue;

    const temperatureC =
      temperatures[i] == null ? null : Number(temperatures[i]);
    const windSpeedMs = windSpeeds[i] == null ? null : Number(windSpeeds[i]);
    const precipitationMm =
      precipitation[i] == null ? null : Number(precipitation[i]);

    results.push({ hour, temperatureC, windSpeedMs, precipitationMm });
  }

  for (const row of results) {
    await prisma.$executeRawUnsafe(
      `INSERT INTO "public"."SiteWeatherHourly"
      ("id", "siteId", "organizationId", "weatherDate", "hour", "observedAt", "latitude", "longitude", "temperatureC", "windSpeedMs", "precipitationMm", "provider", "fetchedAt", "sourceUpdatedAt", "isForecast")
      VALUES ($1, $2, $3, $4::date, $5, $6::timestamp, $7, $8, $9, $10, $11, 'open-meteo', $12::timestamp, $13::timestamp, $14)
      ON CONFLICT ("siteId", "weatherDate", "hour")
      DO UPDATE SET
        "organizationId" = EXCLUDED."organizationId",
        "observedAt" = EXCLUDED."observedAt",
        "latitude" = EXCLUDED."latitude",
        "longitude" = EXCLUDED."longitude",
        "temperatureC" = EXCLUDED."temperatureC",
        "windSpeedMs" = EXCLUDED."windSpeedMs",
        "precipitationMm" = EXCLUDED."precipitationMm",
        "provider" = EXCLUDED."provider",
        "fetchedAt" = EXCLUDED."fetchedAt",
        "sourceUpdatedAt" = EXCLUDED."sourceUpdatedAt",
        "isForecast" = EXCLUDED."isForecast",
        "updatedAt" = CURRENT_TIMESTAMP`,
      crypto.randomUUID(),
      siteId,
      organizationId ?? null,
      dayISO,
      row.hour,
      `${dayISO} ${String(row.hour).padStart(2, "0")}:00:00`,
      latitude,
      longitude,
      row.temperatureC,
      row.windSpeedMs,
      row.precipitationMm,
      now,
      now,
      isForecast,
    );
  }

  return results;
}

async function ensureWeatherForSiteDay(args: {
  siteId: string;
  dayISO: string;
  forceRefresh?: boolean;
}): Promise<{
  dayISO: string;
  location: { latitude: number; longitude: number };
  hours: WeatherHourRow[];
}> {
  const { siteId } = args;
  const dayISO = parseDateKey(args.dayISO);

  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: {
      geofencePolygon: true,
      organizationId: true,
    },
  });
  if (!site) throw new Error("Site not found.");
  if (!site.geofencePolygon)
    throw new Error("Site geofence polygon is missing.");

  const center = computePolygonCentroid(site.geofencePolygon);
  if (!center) {
    throw new Error(
      "Could not determine site coordinates from geofence polygon.",
    );
  }

  let rows = await getStoredSiteWeatherRows(siteId, dayISO);
  const latestUpdateAt = rows.length
    ? await getLatestWeatherUpdateAt(siteId, dayISO)
    : null;
  const shouldRefreshRecent =
    rows.length > 0 &&
    isRecentDay(dayISO) &&
    (!latestUpdateAt ||
      Date.now() - latestUpdateAt.getTime() > RECENT_WEATHER_STALE_MS);
  const shouldFetch =
    args.forceRefresh || rows.length < 24 || shouldRefreshRecent;

  if (shouldFetch) {
    rows = await fetchAndStoreSiteWeather({
      siteId,
      dayISO,
      latitude: center.latitude,
      longitude: center.longitude,
      organizationId: site.organizationId,
    });
  }

  return {
    dayISO,
    location: {
      latitude: center.latitude,
      longitude: center.longitude,
    },
    hours: rows,
  };
}

export async function getSiteWeatherAvailability(siteId: string) {
  if (!siteId) return { hasGeofencePolygon: false };
  await requireUser();
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { geofencePolygon: true },
  });
  return { hasGeofencePolygon: Boolean(site?.geofencePolygon) };
}

export async function getSiteDayWeather(args: {
  siteId: string;
  dayISO: string;
  addressLocation?: WeatherCoordinates;
}) {
  const empty = {
    location: null,
    hours: [],
    address: null,
    addressFromRegistry: false,
  };
  try {
    const user = await requireUser();
    const dayISO = dateSchema.parse(args.dayISO);
    const authorized = await orgCheck(user.id, args.siteId);
    if (!authorized) return { ...empty, unavailableReason: "access" as const };
    const site = await prisma.site.findUnique({
      where: { id: args.siteId, organizationId: authorized.organizationId },
      select: { geofencePolygon: true, geofenceMapLink: true, name: true },
    });
    if (!site) return { ...empty, unavailableReason: "access" as const };
    const limeni = authorized.organizationId === LIMENI_ORGANIZATION_ID;
    const address = limeni ? projectWeatherAddress(site.name) : null;
    const geocoded = args.addressLocation;
    const mapLocation =
      (site.geofencePolygon ? computePolygonCentroid(site.geofencePolygon) : null) ??
      (limeni ? siteWeatherMapLocation(site.geofenceMapLink) : null);
    const browserLocation = address && isWeatherLocation(geocoded) &&
      geocoded.latitude >= 55.5 && geocoded.latitude <= 58.2 &&
      geocoded.longitude >= 20.7 && geocoded.longitude <= 28.3
      ? geocoded
      : null;
    const knownLocation = isWeatherLocation(mapLocation) ? mapLocation : browserLocation;
    const registryLocation = !knownLocation && address
      ? await weatherLocationFromAddress(address)
      : null;
    const location = knownLocation ?? registryLocation;
    if (!location) return { ...empty, address, unavailableReason: "location" as const };

    return {
      dayISO,
      address,
      location,
      addressFromRegistry: Boolean(registryLocation),
      hours: await fetchSiteWeatherDay(dayISO, plannerToday(), location),
      unavailableReason: undefined,
    };
  } catch (error) {
    console.warn("[weather] journal lookup failed", { siteId: args.siteId, error });
    return { ...empty, unavailableReason: "provider" as const };
  }
}

export async function syncRecentActiveDaysWeather() {
  const today = new Date();
  const start = new Date(today);
  start.setUTCDate(today.getUTCDate() - 1);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(today);
  end.setUTCHours(23, 59, 59, 999);

  const [records, photos] = await Promise.all([
    prisma.sitediaryrecords.findMany({
      where: {
        siteId: { not: null },
        archivedAt: null,
        Date: { gte: start, lte: end },
      },
      select: { siteId: true, Date: true },
    }),
    prisma.photos.findMany({
      where: {
        siteId: { not: null },
        Date: { gte: start, lte: end },
      },
      select: { siteId: true, Date: true },
    }),
  ]);

  const tasks = new Map<string, { siteId: string; dayISO: string }>();
  for (const row of [...records, ...photos]) {
    const siteId = row.siteId ?? undefined;
    const dayISO = toDayISOFromDate(row.Date);
    if (!siteId || !dayISO) continue;
    tasks.set(`${siteId}:${dayISO}`, { siteId, dayISO });
  }

  const outcomes: Array<{
    siteId: string;
    dayISO: string;
    ok: boolean;
    error?: string;
  }> = [];
  for (const task of tasks.values()) {
    try {
      await ensureWeatherForSiteDay({
        siteId: task.siteId,
        dayISO: task.dayISO,
        forceRefresh: true,
      });
      outcomes.push({ ...task, ok: true });
    } catch (err: any) {
      outcomes.push({
        ...task,
        ok: false,
        error: err?.message ?? "weather_sync_failed",
      });
    }
  }

  return {
    ok: true,
    scanned: tasks.size,
    synced: outcomes.filter((item) => item.ok).length,
    failed: outcomes.filter((item) => !item.ok).length,
    outcomes,
  };
}

// Site diary records actions

export async function saveSiteDiaryRecord({
	rows,
	userId,
	workerId,
	siteId,
	originalUserComment,
	originalAudioUrl,
	evalMetadata,
	rowQuality,
	sourceMessageId,
	diaryIntakeRun,
}: {
	rows: any[];
	userId?: string;
	workerId?: string;
	siteId?: string;
	originalUserComment?: string;
	originalAudioUrl?: string | null;
	evalMetadata?: Record<string, unknown>;
	rowQuality?: Array<{ status: "accepted" | "needs_review"; reason: string }>;
	sourceMessageId?: string | null;
	diaryIntakeRun?: {
		id: string;
		leaseToken: string;
		reply: string;
		positionIds: Array<string | null>;
		positions: Array<{ id: string; code: string; name: string }>;
	};
}) {
	const validRows = rows.filter(hasMeaningfulSiteDiaryContent);
	const qualities = new Map(
		rows.map((row, index) => [row, rowQuality?.[index]]),
	);

  if (!validRows.length) {
    const rawOriginalAudioUrlPreview =
      originalAudioUrl ?? getWhatsappSourceContext().originalAudioUrl ?? null;
    const resolvedOriginalAudioUrlPreview = resolvePersistableAudioUrl(
      rawOriginalAudioUrlPreview,
    );

    console.log("--- saveSiteDiaryRecord END: No records to insert ---");
    console.warn(
      "[originalAudioUrl][saveSiteDiaryRecord] no rows inserted after filtering",
      {
        inputRowCount: rows?.length ?? 0,
        hasOriginalAudioUrl: Boolean(resolvedOriginalAudioUrlPreview),
      },
    );
    return { ok: false, message: "No records to insert" };
  }

  const whatsappAudioContext = consumeWhatsappAudioSourceContext();
  const sourcePhotoUrls = await getDiarySourcePhotoUrls({ siteId, userId, workerId });
  const resolvedSourceMessageId =
    sourceMessageId ?? whatsappAudioContext.messageId ?? null;
  const rawOriginalAudioUrl =
    originalAudioUrl ?? whatsappAudioContext.originalAudioUrl ?? null;
  const resolvedOriginalAudioUrl =
    resolvePersistableAudioUrl(rawOriginalAudioUrl);

  if (rawOriginalAudioUrl && !resolvedOriginalAudioUrl) {
    console.warn(
      "[originalAudioUrl][saveSiteDiaryRecord] rejected non-persistable audio URL",
      {
        rejectedUrlHostname: (() => {
          try {
            return new URL(rawOriginalAudioUrl).hostname;
          } catch {
            return "<invalid-url>";
          }
        })(),
      },
    );
  }

  // 🪵 LOG: Initial inputs for context
  console.log("[originalAudioUrl][saveSiteDiaryRecord] called", {
    rowCount: rows?.length ?? 0,
    userId: userId ?? null,
    workerId: workerId ?? null,
    siteId: siteId ?? null,
    hasOriginalAudioUrl: Boolean(resolvedOriginalAudioUrl),
    originalAudioUrlLength: resolvedOriginalAudioUrl?.length ?? 0,
  });

  // NEW: Determine the entity and fetch the organization ID
  const entityId = workerId ?? userId;
  const isWorker = !!workerId;

  // 🪵 LOG: Derived entity info

  const fullName = entityId
    ? isWorker
      ? await getWorkerFullNameById(entityId)
      : await getUserFullNameById(entityId)
    : null;

  const formattedOriginalUserComment = formatOriginalUserComment(
    originalUserComment,
    fullName,
  );

  let org: string | null = null;
  if (entityId) {
    // Assuming getOrganizationIdByWorkerId and getOrganizationIdByUserId exist
    // NEW: Use the appropriate lookup function based on whether workerId or userId is present
    if (isWorker) {
      org = await getOrganizationIdByWorkerId(entityId);
    } else {
      org = await getOrganizationIdByUserId(entityId);
    }

    // 🪵 LOG: Organization lookup result
    console.log(`Organization ID found: ${org}`);
  } else {
    // 🪵 LOG: No entity
    console.log("Organization ID skipped: No userId or workerId found.");
  }
  console.log("---------------------------------");

  const quantityProfileConfig = siteId
    ? await prisma.site.findUnique({
        where: { id: siteId },
        select: { siteDiaryRecordsMap: true },
      })
    : null;
  const diaryConfig = quantityProfileConfig?.siteDiaryRecordsMap as
    | Record<string, unknown>
    | null;
  const quantityProfileEnabled = hasDefaultConstructionQuantityProfile(diaryConfig);
  const unitForWork = createDefaultConstructionDiaryUnitResolver(diaryConfig);

  // Make sure requireUser() is not triggering a redirect!
  // Defensive: Only save rows containing diary content.
  const toInsert: NormalizedSiteDiaryInsertRow[] = validRows.map((sourceRow, idx) => {
    const row = {
      ...sourceRow,
      ...reconcileDiaryQuantityUnit(sourceRow, unitForWork(sourceRow.Works), quantityProfileEnabled),
    };
    const out = {
      // UPDATE: Conditionally set userId or workerId
      userId: userId ?? undefined,
      workerId: workerId ?? undefined,
      siteId: siteId ?? undefined,
      organizationId: org ?? undefined,

      Date: row.Date ? new Date(row.Date) : undefined,
      Date_Custom_1: row.Date_Custom_1
        ? new Date(row.Date_Custom_1)
        : undefined,
      Date_Custom_2: row.Date_Custom_2
        ? new Date(row.Date_Custom_2)
        : undefined,

      Location: row.Location || undefined,
      Location_Custom_1: row.Location_Custom_1 || undefined,
      Location_Custom_2: row.Location_Custom_2 || undefined,

      Works: row.Works || undefined,
      Works_Custom_1: row.Works_Custom_1 || undefined,
      Works_Custom_2: row.Works_Custom_2 || undefined,

      Comments: row.Comments || undefined,
      Comments_Custom_1: actualQuantityForStorage(row, quantityProfileEnabled),
      Comments_Custom_2: row.Comments_Custom_2 || undefined,

      originalUserComment: formattedOriginalUserComment,
      originalAudioUrl:
        idx === 0 ? resolvedOriginalAudioUrl || undefined : undefined,

			Units: row.Units || undefined,
			Amounts: toNullableNumber(row.Amounts),
			WorkersInvolved: toNullableNumber(row.WorkersInvolved),
			TimeInvolved: toNullableNumber(row.TimeInvolved),
			evalMetadata: qualities.get(sourceRow)
				? { ...evalMetadata, diaryQuality: qualities.get(sourceRow) }
				: (evalMetadata ?? undefined),
			Photos: sourcePhotoUrls,
		};

    // 🪵 LOG: Transformed row object
    console.log(
      `Transformed Row #${idx + 1} (Original Data: ${JSON.stringify({
        location: row.location,
        works: row.works,
      })}):`,
    );
    console.log(out);
    console.log("[originalAudioUrl][saveSiteDiaryRecord] prepared row", {
      rowIndex: idx,
      hasOriginalAudioUrl: Boolean(out.originalAudioUrl),
      hasLocation: Boolean(out.Location),
      hasWorks: Boolean(out.Works),
    });

    return out;
  });

  try {
    const reviewScope = await prepareDiaryReviewScope({
      siteId,
      userId,
      organizationId: org,
      isEval: evalMetadata?.isEval === true,
      senderPhone: getWhatsappSourceContext().senderPhone,
      sourceMessageId: resolvedSourceMessageId,
    });
    if (diaryIntakeRun && !reviewScope) throw new Error("INTAKE_SCOPE_LOST");
    const records = await prisma.$transaction(async (tx) => {
      const insertedRecords: any[] = [];
      const batch =
        userId && siteId && resolvedSourceMessageId
          ? await tx.siteDiarySaveBatch.create({
              data: {
                userId,
                siteId,
                sourceMessageId: resolvedSourceMessageId,
                originalText:
                  formattedOriginalUserComment ?? originalUserComment ?? "",
              },
            })
          : null;

      for (const row of toInsert) {
        const created = await tx.sitediaryrecords.create({
          data: {
            ...row,
            saveBatchId: batch?.id,
            evalMetadata: diaryReviewSourceMetadata(row.evalMetadata, reviewScope),
          },
          select: savedSiteDiaryRecordSelect,
        });

        const mismatchedField = findNumericPersistenceMismatch(row, created);
        if (!mismatchedField) {
          insertedRecords.push(created);
          continue;
        }

        console.warn(
          "[saveSiteDiaryRecord] repairing numeric persistence mismatch",
          {
            recordId: created.id,
            field: mismatchedField,
            expected: row[mismatchedField],
            actual: created[mismatchedField],
          },
        );

        const repaired = await tx.sitediaryrecords.update({
          where: { id: created.id },
          data: numericRepairData(row),
          select: savedSiteDiaryRecordSelect,
        });

        const stillMismatchedField = findNumericPersistenceMismatch(
          row,
          repaired,
        );
        if (stillMismatchedField) {
          throw new Error(
            `Numeric persistence mismatch for ${stillMismatchedField}: expected ${row[stillMismatchedField]}, got ${repaired[stillMismatchedField]}`,
          );
        }

        insertedRecords.push(repaired);
      }

      if (diaryIntakeRun && reviewScope) {
        const completed = await tx.constructionDiaryReviewRun.updateMany({
          where: {
            id: diaryIntakeRun.id,
            leaseToken: diaryIntakeRun.leaseToken,
            status: "running",
            siteId: reviewScope.siteId,
            userId: reviewScope.userId,
            organizationId: reviewScope.organizationId,
          },
          data: {
            status: "completed",
            finishedAt: new Date(),
            recordIds: insertedRecords.map((record) => record.id),
            snapshot: JSON.parse(JSON.stringify({
              mode: "direct",
              sourceText: originalUserComment,
              reply: diaryIntakeRun.reply,
              positions: diaryIntakeRun.positions,
              generatedRecords: insertedRecords.map((record, index) => ({
                ...record,
                positionId: diaryIntakeRun.positionIds[index] ?? null,
              })),
            })),
          },
        });
        if (completed.count !== 1) throw new Error("INTAKE_RUN_CHANGED");
      }
      return insertedRecords;
    }, diaryIntakeRun ? { timeout: 15000 } : undefined);
    const finalCount = records.length;

    console.log("[originalAudioUrl][saveSiteDiaryRecord] completion", {
      finalCount,
    });

    return {
      ok: true,
      count: finalCount,
      recordIds: records.map((record) => record.id),
      records,
      normalizedInsertRows: toInsert,
    }; //Multitenant
  } catch (err: any) {
    console.error("❌ [saveSiteDiaryRecord] error", err);
    return { ok: false, message: err.message, normalizedInsertRows: toInsert };
  }
}

export async function saveSiteDiaryRecordFromWeb({ rows, siteId }) {
  const user = await requireUser();
  const authorizedSite = await orgCheck(user.id, siteId);
  if (!authorizedSite) throw new Error("Site not found");
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { siteDiaryRecordsMap: true },
  });
  const quantityProfileEnabled = hasDefaultConstructionQuantityProfile(
    site?.siteDiaryRecordsMap as Record<string, any> | null,
  );
  const unitForWork = createDefaultConstructionDiaryUnitResolver(
    site?.siteDiaryRecordsMap as Record<string, unknown> | null,
  );

  // Defensive: Only save if at least one row with location or works
  const toInsert = rows.map((sourceRow: Record<string, any>, idx: number) => {
    const row: Record<string, any> = {
      ...sourceRow,
      ...reconcileDiaryQuantityUnit(sourceRow, unitForWork(sourceRow.Works), quantityProfileEnabled),
    };
    const out = {
      userId: user.id ?? undefined,
      siteId: siteId ?? undefined,
      organizationId: authorizedSite.organizationId ?? undefined,

      Date: row.Date ? new Date(row.Date) : undefined,
      Date_Custom_1: row.Date_Custom_1
        ? new Date(row.Date_Custom_1)
        : undefined,
      Date_Custom_2: row.Date_Custom_2
        ? new Date(row.Date_Custom_2)
        : undefined,
      Location: row.Location || undefined,
      Location_Custom_1: row.Location_Custom_1 || undefined,
      Location_Custom_2: row.Location_Custom_2 || undefined,
      Works: row.Works || undefined,
      Works_Custom_1: row.Works_Custom_1 || undefined,
      Works_Custom_2: row.Works_Custom_2 || undefined,
      Comments: row.Comments || undefined,
      Comments_Custom_1: actualQuantityForStorage(row, quantityProfileEnabled),
      Comments_Custom_2: row.Comments_Custom_2 || undefined,
      Units: row.Units || undefined,
      Amounts: toNullableNumber(row.Amounts),
      WorkersInvolved: toNullableNumber(row.WorkersInvolved),
      TimeInvolved: toNullableNumber(row.TimeInvolved),
      Photos: [],
    };
    console.log(`Prepared insert row ${idx}:`, out);
    return out;
  });

  if (!toInsert.length) {
    return { ok: false, message: "No records to insert" };
  }

  // Bulk insert
  let createdRecords: Array<{ id: string; Works: string | null }> = [];
  try {
    createdRecords = await prisma.sitediaryrecords.createManyAndReturn({
      data: toInsert,
      select: { id: true, Works: true },
    });
  } catch (err: any) {
    return { ok: false, message: err.message };
  }

  await syncDefaultConstructionForma2WorkAssignments({
    siteId,
    records: createdRecords.map((record) => ({
      id: record.id,
      work: record.Works,
    })),
  }).catch((error) => {
    console.error(
      "Failed to sync Forma 2 assignments for new diary records",
      error,
    );
  });

  // Optionally, revalidate data on page
  // revalidatePath("/site-diary");

  console.log("Insert successful. Inserted:", toInsert.length, "records.");
  return { ok: true, count: toInsert.length };
}

const legacyDiaryEditSelect = {
  ...diaryReviewFields,
  siteId: true,
  Date_Custom_1: true,
  Date_Custom_2: true,
  Location_Custom_1: true,
  Location_Custom_2: true,
  Works_Custom_1: true,
  Works_Custom_2: true,
  Comments_Custom_2: true,
  Site: { select: { siteDiaryRecordsMap: true } },
} as const;

type LegacyDiaryEditRecord = Prisma.sitediaryrecordsGetPayload<{
  select: typeof legacyDiaryEditSelect;
}>;

async function saveLegacyDiaryEdit(
  db: Prisma.TransactionClient,
  id: string,
  current: LegacyDiaryEditRecord,
  fields: Record<string, unknown>,
  user: { id: string; given_name?: string | null; family_name?: string | null },
  sbStommeOrganizationId?: string,
) {
  if (!current.siteId) throw new Error("Site diary record not found");
  let submitted = fields;
  if (sbStommeOrganizationId) {
    const { siteId: _siteId, ...changes } = fields;
    const parsed = diaryEditFields.safeParse(changes);
    if (!parsed.success) throw new Error("Pārbaudiet ievadītos laukus.");
    submitted = parsed.data;
  }
  const nextFields: Record<string, unknown> & { siteId: string } = {
    ...submitted,
    siteId: current.siteId,
  };
  const diaryConfig = current.Site?.siteDiaryRecordsMap as Record<string, unknown> | null;
  const quantityProfile = hasDefaultConstructionQuantityProfile(diaryConfig);
  const merged = { ...current, ...submitted };
  const workUnit = createDefaultConstructionDiaryUnitResolver(diaryConfig)(merged.Works);
  let unitGuard: Record<string, unknown> = {};
  if (["Works", "Units", "Amounts", "Comments_Custom_1"].some((key) => Object.hasOwn(submitted, key))) {
    const patch = reconcileDiaryQuantityUnit(merged, workUnit, quantityProfile);
    Object.assign(nextFields, patch);
    if (Object.keys(patch).length) {
      unitGuard = Object.fromEntries([...new Set(["Works", "Units", ...Object.keys(patch)])].map(key => [key, current[key as keyof typeof current] ?? null]));
    }
  }
  if (
    quantityProfile &&
    Object.hasOwn(nextFields, DEFAULT_CONSTRUCTION_ACTUAL_QUANTITY_FIELD)
  ) {
    nextFields[DEFAULT_CONSTRUCTION_ACTUAL_QUANTITY_FIELD] =
      normalizeActualQuantityForStorage(
        nextFields[DEFAULT_CONSTRUCTION_ACTUAL_QUANTITY_FIELD],
      );
  }

  let evalMetadata = recordDiaryHumanEdit(current, submitted, nextFields, user.id, {
    unit: workUnit,
    useActualQuantity: quantityProfile,
  });
  if (sbStommeOrganizationId) {
    const savedFields = diaryEditFields.parse(
      Object.fromEntries(
        Object.entries(nextFields).filter(([field, value]) => field !== "siteId" && value !== undefined),
      ),
    );
    const marker = evalMetadata?.diaryHumanEdit;
    const savedAt =
      marker && typeof marker === "object" && !Array.isArray(marker) &&
      "editedAt" in marker && typeof marker.editedAt === "string"
        ? marker.editedAt
        : new Date().toISOString();
    const name = [user.given_name, user.family_name].filter(Boolean).join(" ").trim();
    const history = appendDiaryEdit(
      current,
      { ...current, ...savedFields },
      { kind: "user", id: user.id, ...(name ? { name } : {}) },
      savedAt,
    );
    if (history.length > readDiaryEditHistory(current).length) {
      evalMetadata = {
        ...(evalMetadata ?? diaryMetadata(current).stored),
        sbStommeEditHistory: history,
      };
      if (isSubmittedDiaryWork(current)) {
        nextFields.sbStommeApprovedAt = null;
        nextFields.sbStommeApprovedByUserId = null;
      }
    }
  }
  return db.sitediaryrecords.update({
    where: {
      id,
      ...unitGuard,
      ...(sbStommeOrganizationId ? diaryRecordScope(current.siteId, sbStommeOrganizationId) : {}),
      ...(evalMetadata
        ? { evalMetadata: { equals: current.evalMetadata ?? Prisma.AnyNull } }
        : {}),
    },
    data: evalMetadata ? { ...nextFields, evalMetadata } : nextFields,
  });
}

export async function updateSiteDiaryRecord({ id, evalMetadata: _evalMetadata, ...fields }: {
  id: string;
  [key: string]: unknown;
}) {
  let sbStommeTrace: ReturnType<typeof createPerfTrace> | undefined;
  try {
    const user = await requireUser();
    const current = await prisma.sitediaryrecords.findUnique({
      where: { id },
      select: legacyDiaryEditSelect,
    });
    if (!current?.siteId) throw new Error("Site diary record not found");
    const site = await orgCheck(user.id, current.siteId);
    if (!site) throw new Error("Site diary record not found");

    const organizationId = site.organizationId;
    const sbStomme = organizationId && hasSbStommeAssignment(
      await prisma.flowAssignment.findUnique({ where: { organizationId } }),
      organizationId,
    );
    const trace = sbStomme
      ? createPerfTrace({ route: "updateSbStommeLegacyDiary", category: "action", siteId: site.id })
      : undefined;
    sbStommeTrace = trace;
    const updated = trace
      ? await prisma.$transaction(async (tx) => {
          const access = await requireSbStommeDiaryAccess(tx, site.id, user.id, trace);
          if (!access.canManageTeam) throw new Error("Nav tiesību labot projekta ierakstus.");
          const record = await tx.sitediaryrecords.findFirst({
            where: { id, ...diaryRecordScope(site.id, access.site.organizationId) },
            select: legacyDiaryEditSelect,
          });
          if (!record) throw new Error("Ieraksts nav pieejams.");
          return saveLegacyDiaryEdit(tx, id, record, fields, user, access.site.organizationId);
        }, { isolationLevel: "Serializable" })
      : await saveLegacyDiaryEdit(prisma, id, current, fields, user);
    if (updated.siteId) {
      await syncDefaultConstructionForma2WorkAssignments({
        siteId: updated.siteId,
        records: [{ id: updated.id, work: updated.Works }],
      }).catch((error) => {
        console.error(
          "Failed to sync Forma 2 assignment for diary record",
          error,
        );
      });
    }
    trace?.end({ status: 200 });
    return { ok: true, record: updated };
  } catch (err: any) {
    sbStommeTrace?.fail(err, { status: 500 });
    console.error("Error updating record:", err);
    return { ok: false, message: err.code === "P2025" || err.code === "P2034" ? "Ieraksts pa šo laiku mainīts. Atjaunojiet žurnālu un pārskatiet izmaiņas." : err.message };
  }
}

const SITE_DIARY_CORRECTION_WINDOW_MS = 15 * 60 * 1000;

export async function getPendingSiteDiaryCorrection(args: {
  siteId: string;
  userId: string;
}) {
  const pending = await prisma.siteDiaryCorrectionSession.findUnique({
    where: { siteId_userId: { siteId: args.siteId, userId: args.userId } },
  });
  if (
    !pending ||
    pending.status !== "pending" ||
    pending.updatedAt.getTime() <= Date.now() - SITE_DIARY_CORRECTION_WINDOW_MS
  ) return null;
  const batch = await prisma.siteDiarySaveBatch.findFirst({
    where: {
      id: pending.targetBatchId,
      siteId: args.siteId,
      userId: args.userId,
      status: "active",
    },
    select: { id: true },
  });
  if (!batch) return null;
  const records = await prisma.sitediaryrecords.findMany({
    where: {
      saveBatchId: pending.targetBatchId,
      siteId: args.siteId,
      userId: args.userId,
      archivedAt: null,
    },
    select: { BISId: true },
  });
  return records.length && !records.some((record) => record.BISId) ? pending : null;
}

async function resolveCorrectionBatch(args: {
  siteId: string;
  userId: string;
  replyToMessageId?: string | null;
}) {
  if (args.replyToMessageId) {
    const replied = await prisma.siteDiarySaveBatch.findUnique({
      where: { sourceMessageId: args.replyToMessageId },
    });
    if (
      replied?.siteId === args.siteId &&
      replied.userId === args.userId &&
      replied.status === "active"
    ) {
      return replied;
    }
  }
  return prisma.siteDiarySaveBatch.findFirst({
    where: { siteId: args.siteId, userId: args.userId, status: "active" },
    orderBy: { createdAt: "desc" },
  });
}

export async function startSiteDiaryCorrection(args: {
  siteId: string;
  userId: string;
  messageId: string;
  replyToMessageId?: string | null;
}) {
  const batch = await resolveCorrectionBatch(args);
  if (!batch)
    return { ok: false as const, reason: "no-eligible-batch" as const };
  const blocked = await prisma.sitediaryrecords.findFirst({
    where: { saveBatchId: batch.id, archivedAt: null, BISId: { not: null } },
    select: { id: true },
  });
  if (blocked) return { ok: false as const, reason: "bis-linked" as const };
  await prisma.siteDiaryCorrectionSession.upsert({
    where: { siteId_userId: { siteId: args.siteId, userId: args.userId } },
    create: {
      siteId: args.siteId,
      userId: args.userId,
      targetBatchId: batch.id,
      requestedByMessageId: args.messageId,
      replyToSourceMessageId: args.replyToMessageId ?? null,
    },
    update: {
      targetBatchId: batch.id,
      requestedByMessageId: args.messageId,
      replyToSourceMessageId: args.replyToMessageId ?? null,
      status: "pending",
    },
  });
  return { ok: true as const, batch };
}

export async function getSiteDiaryCorrectionTarget(args: {
  siteId: string;
  userId: string;
  replyToMessageId?: string | null;
  requirePendingCorrection?: boolean;
}) {
  const pending = await getPendingSiteDiaryCorrection(args);
  if (args.requirePendingCorrection && !pending) return null;
  const batch =
    pending?.status === "pending"
      ? await prisma.siteDiarySaveBatch.findFirst({
          where: {
            id: pending.targetBatchId,
            siteId: args.siteId,
            userId: args.userId,
            status: "active",
          },
        })
      : await resolveCorrectionBatch(args);
  if (!batch) return null;
  const records = await prisma.sitediaryrecords.findMany({
    where: {
      saveBatchId: batch.id,
      siteId: args.siteId,
      userId: args.userId,
      archivedAt: null,
    },
    orderBy: { createdAt: "asc" },
  });
  return { batch, records, pending };
}

export async function archiveAndReplaceSiteDiaryBatch(args: {
  siteId: string;
  userId: string;
  correctionMessageId: string;
  correctionText: string;
  expectedTargetBatchId?: string;
  rows: Record<string, any>[];
  replyToMessageId?: string | null;
  requirePendingCorrection?: boolean;
  evalMetadata?: Record<string, unknown>;
}) {
  const existingAudit = await prisma.siteDiaryCorrectionAudit.findUnique({
    where: { correctionMessageId: args.correctionMessageId },
  });
  if (existingAudit) {
    const oldIds = Array.isArray(existingAudit.oldRecordIds)
      ? existingAudit.oldRecordIds
      : [];
    const newIds = Array.isArray(existingAudit.newRecordIds)
      ? existingAudit.newRecordIds.filter(
          (id): id is string => typeof id === "string",
        )
      : [];
    const records = newIds.length
      ? await prisma.sitediaryrecords.findMany({
          where: { id: { in: newIds } },
          select: savedSiteDiaryRecordSelect,
        })
      : [];
    const recordById = new Map(records.map((record) => [record.id, record]));
    return {
      ok: true as const,
      idempotent: true,
      oldCount: oldIds.length,
      count: newIds.length,
      records: newIds.map((id) => recordById.get(id)).filter(Boolean),
    };
  }
  const target = await getSiteDiaryCorrectionTarget(args);
  if (!target || !target.records.length)
    return { ok: false as const, reason: "no-eligible-batch" as const };
  if (args.expectedTargetBatchId && target.batch.id !== args.expectedTargetBatchId)
    return { ok: false as const, reason: "target-changed" as const };
  if (target.records.some((record) => Boolean(record.BISId))) {
    return { ok: false as const, reason: "bis-linked" as const };
  }
  const validRows = args.rows.filter(hasMeaningfulSiteDiaryContent);
  if (!validRows.length)
    return { ok: false as const, reason: "no-records" as const };

  const [correctionPhotos, site] = await Promise.all([
    getDiarySourcePhotoUrls(args),
    prisma.site.findUnique({
      where: { id: args.siteId },
      select: { siteDiaryRecordsMap: true },
    }),
  ]);
  const reviewScope = await prepareDiaryReviewScope({
    siteId: args.siteId,
    userId: args.userId,
    organizationId: target.records[0].organizationId,
    isEval: args.evalMetadata?.isEval === true,
    senderPhone: getWhatsappSourceContext().senderPhone,
    sourceMessageId: getWhatsappSourceContext().messageId,
  });
  const unitForWork = createDefaultConstructionDiaryUnitResolver(
    site?.siteDiaryRecordsMap as Record<string, unknown> | null,
  );
	const correctionQuantityProfile = hasDefaultConstructionQuantityProfile(
		site?.siteDiaryRecordsMap as Record<string, unknown> | null,
	);

  const result = await prisma.$transaction(async (tx) => {
    const activeBatch = await tx.siteDiarySaveBatch.findFirst({
      where: {
        id: target.batch.id,
        siteId: args.siteId,
        userId: args.userId,
        status: "active",
      },
    });
    if (!activeBatch) {
      throw new Error(
        "Correction target changed or no longer belongs to this site",
      );
    }
    const locked = await tx.sitediaryrecords.findMany({
      where: {
        saveBatchId: target.batch.id,
        siteId: args.siteId,
        userId: args.userId,
        archivedAt: null,
      },
    });
    if (
      locked.length !== target.records.length ||
      locked.some((record) => Boolean(record.BISId))
    ) {
      throw new Error("Correction target changed or became BIS-linked");
    }
    const newBatch = await tx.siteDiarySaveBatch.create({
      data: {
        siteId: args.siteId,
        userId: args.userId,
        sourceMessageId: args.correctionMessageId,
        originalText: `${target.batch.originalText}\nCorrection: ${args.correctionText}`,
      },
    });
    const first = locked[0];
    const created = [] as any[];
    for (let index = 0; index < validRows.length; index += 1) {
      const row = validRows[index];
      created.push(
        await tx.sitediaryrecords.create({
          data: {
            ...row,
            ...reconcileDiaryQuantityUnit(row, unitForWork(row.Works), correctionQuantityProfile),
            userId: args.userId,
            siteId: args.siteId,
            organizationId: first.organizationId,
            saveBatchId: newBatch.id,
            originalUserComment: `${target.batch.originalText}\nCorrection: ${args.correctionText}`,
            originalAudioUrl: index === 0 ? first.originalAudioUrl : null,
            evalMetadata: diaryReviewSourceMetadata(args.evalMetadata, reviewScope),
            Photos: [...new Set([...locked.flatMap((record) => record.Photos ?? []), ...correctionPhotos])],
          },
          select: savedSiteDiaryRecordSelect,
        }),
      );
    }
    const now = new Date();
    await tx.sitediaryrecords.updateMany({
      where: {
        saveBatchId: target.batch.id,
        siteId: args.siteId,
        userId: args.userId,
        archivedAt: null,
      },
      data: {
        archivedAt: now,
        archiveReason: "whatsapp-correction",
        archivedByMessageId: args.correctionMessageId,
      },
    });
    const archivedBatch = await tx.siteDiarySaveBatch.updateMany({
      where: {
        id: target.batch.id,
        siteId: args.siteId,
        userId: args.userId,
        status: "active",
      },
      data: {
        status: "archived",
        archivedAt: now,
        replacementBatchId: newBatch.id,
      },
    });
    if (archivedBatch.count !== 1) {
      throw new Error("Correction target changed before archiving");
    }
    await tx.siteDiaryCorrectionAudit.create({
      data: {
        siteId: args.siteId,
        userId: args.userId,
        oldBatchId: target.batch.id,
        newBatchId: newBatch.id,
        correctionMessageId: args.correctionMessageId,
        correctionText: args.correctionText,
        oldRecordIds: locked.map((record) => record.id),
        newRecordIds: created.map((record) => record.id),
      },
    });
    await tx.siteDiaryCorrectionSession.deleteMany({
      where: { siteId: args.siteId, userId: args.userId },
    });
    return { newBatch, created };
  });
  return {
    ok: true as const,
    idempotent: false,
    oldCount: target.records.length,
    count: result.created.length,
    records: result.created,
  };
}

export async function deleteSiteDiaryRecord({
  id,
  siteId,
  flowId,
}: {
  id: string;
  siteId?: string | null;
  flowId?: string | null;
}) {
  // id is the Prisma row ID (UUID)
  if (await shouldUseZtcRecordsForSite(siteId, { flowId })) {
    const user = await requireUser();
    const record = await prisma.ztcRecords.findUnique({ where: { id }, select: { siteId: true } });
    if (!record?.siteId || (siteId && record.siteId !== siteId)) throw new Error("Record not found");
    await orgCheck(user.id, record.siteId);
    await auditZtcMutation("deleteSiteDiaryRecord", (tx) => tx.ztcRecords.delete({ where: { id } }),
      { source: "manual", actorId: user.id });
  } else {
    await prisma.sitediaryrecords.delete({ where: { id } });
  }
  return { success: true };
}

export async function getSiteDiaryRecord({ siteId, date }) {
  const trace = createPerfTrace({
    route: "action.siteDiary.getRecord",
    category: "action",
    siteId,
  });
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId);
  const selectedDate = new Date(date);
  const dateISO = Number.isNaN(selectedDate.getTime())
    ? undefined
    : selectedDate.toISOString().slice(0, 10);

  // Get records for the *same day* (ignoring time)
  const start = new Date(selectedDate);
  start.setHours(0, 0, 0, 0);
  const end = new Date(selectedDate);
  end.setHours(23, 59, 59, 999);

  try {
    const recordQuery = {
      where: useZtcRecords
        ? {
            siteId,
            Date_Custom_2: { not: null },
            NOT: [{ Date: null }, { Works: null }, { Works: "" }],
            AND: [buildZtcNotCancelledWhere()],
            OR: [
              { Date: { gte: start, lte: end } },
              { Date_Custom_1: { gte: start, lte: end } },
            ],
          }
        : {
            siteId,
            archivedAt: null,
            OR: [
              { Date: { gte: start, lte: end } },
              { Date_Custom_1: { gte: start, lte: end } },
            ],
          },
      orderBy: [{ createdAt: "desc" as const }],
      // Pick only the fields you use in your row
      select: {
        id: true,
        createdAt: true,
        Date: true,
        Date_Custom_1: true,
        Date_Custom_2: true,
        Location: true,
        Location_Custom_1: true,
        Location_Custom_2: true,
        Works: true,
        Works_Custom_1: true,
        Works_Custom_2: true,

        Units: true,
        Amounts: true,
        WorkersInvolved: true,
        TimeInvolved: true,
        ...(useZtcRecords ? { pausedAt: true, pauseIntervals: true } : {}),
        Comments: true,
        Comments_Custom_1: true,
        Comments_Custom_2: true,
        originalUserComment: true,
        originalAudioUrl: true,

        // >>> START: NEW FIELDS for 'Created by' logic
        userId: true, // Keep userId for update payload
        workerId: true, // Keep workerId for update payload
        User: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        Worker: {
          select: {
            name: true,
            surname: true,
          },
        },
        // <<< END: NEW FIELDS
      },
    };
    const records = await trace.measure("recordsQuery", () =>
      useZtcRecords
        ? prisma.ztcRecords.findMany(recordQuery)
        : prisma.sitediaryrecords.findMany(recordQuery),
    );

    // Helper function to build the full name from parts
    const formatCreatorName = (
      firstName: string | null | undefined,
      lastName: string | null | undefined,
    ): string => {
      const parts: string[] = [];
      if (firstName) parts.push(firstName);
      if (lastName) parts.push(lastName);
      return parts.join(" ");
    };

    // Map to frontend row structure
    const rows = records.map((rec) => {
      let createdBy = "";

      if (rec.User) {
        // Created by User
        createdBy = formatCreatorName(rec.User.firstName, rec.User.lastName);
      } else if (rec.Worker) {
        // Created by Worker
        createdBy = formatCreatorName(rec.Worker.name, rec.Worker.surname);
      }
      if (!createdBy) {
        createdBy = getCreatorNameFromOriginalComment(rec.originalUserComment);
      }

      return {
        id: rec.id,
        createdAt: rec.createdAt,
        Date: rec.Date,
        Date_Custom_1: rec.Date_Custom_1,
        Date_Custom_2: rec.Date_Custom_2,

        Location: rec.Location || "",
        Location_Custom_1: rec.Location_Custom_1 || "",
        Location_Custom_2: rec.Location_Custom_2 || "",

        Works: rec.Works || "",
        Works_Custom_1: rec.Works_Custom_1 || "",
        Works_Custom_2: rec.Works_Custom_2 || "",

        Units: rec.Units || "",
        Amounts: rec.Amounts?.toString() || "",
        WorkersInvolved: rec.WorkersInvolved?.toString() || "",
        TimeInvolved: rec.TimeInvolved?.toString() || "",
        pausedAt: "pausedAt" in rec ? rec.pausedAt || null : null,
        pauseIntervals:
          "pauseIntervals" in rec ? (rec.pauseIntervals ?? []) : [],

        Comments: rec.Comments || "",
        Comments_Custom_1: rec.Comments_Custom_1 || "",
        Comments_Custom_2: rec.Comments_Custom_2 || "",
        originalUserComment: rec.originalUserComment || "",
        originalAudioUrl: rec.originalAudioUrl || "",

        // >>> NEW FIELD
        createdBy: createdBy || "N/A",
        // <<< NEW FIELD
      };
    });

    trace.end({
      status: 200,
      extra: {
        date: dateISO,
        returnedCount: rows.length,
      },
    });

    return rows;
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: { date: dateISO },
    });
    throw error;
  }
}

type SiteDiaryRecordsPageOptions = SiteDiaryFlowHint & FimaDiaryFilters & {
  page?: number;
  pageSize?: number;
  workFilter?: string;
  floorFilter?: string;
  workFilters?: string[];
  floorFilters?: string[];
  elementFilter?: string;
  workerFilter?: string;
  sbStommeWorkerFilter?: string;
  sbStommeWorkerFilters?: string[];
  keyword?: string;
  sbStommeReview?: boolean;
  sbStommeDeviationStatus?: "open" | "resolved";
  sbStommeInspectionStatus?: "pending" | "approved";
};

type SiteDiaryPageRow = ConstructionDiaryListRow & {
  sbStommePerson?: WorkDiaryLabel;
  sbStommeReview?: SbStommeLegacyReview;
  sbStommePlan?: SbStommeWorkPlan;
  sbStommeActualCost?: number | null;
  sbStommePositionCode?: string;
  sbStommeTimeRange?: string;
  sbStommeDeviation?: SbStommeDiaryDeviation;
  sbStommeInspection?: SbStommeDiaryInspection;
};

const SITE_DIARY_LIST_DEFAULT_PAGE_SIZE = 50;
const SITE_DIARY_LIST_MAX_PAGE_SIZE = 100;

function normalizeSiteDiaryPage(value: unknown) {
  const page = Number(value);
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
}

function normalizeSiteDiaryPageSize(value: unknown) {
  const pageSize = Number(value);
  if (!Number.isFinite(pageSize) || pageSize <= 0)
    return SITE_DIARY_LIST_DEFAULT_PAGE_SIZE;
  return Math.min(
    SITE_DIARY_LIST_MAX_PAGE_SIZE,
    Math.max(1, Math.floor(pageSize)),
  );
}

function compactFilterValue(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed && trimmed !== "__ALL__" ? trimmed : null;
}

function diaryFilterCondition(value?: string, values?: string[]) {
  if (!Array.isArray(values)) return compactFilterValue(value);
  const selected = values.flatMap((item) => {
    const option = typeof item === "string" ? compactFilterValue(item) : null;
    return option ? [option] : [];
  });
  return selected.length ? { in: [...new Set(selected)] } : compactFilterValue(value);
}

function sbStommePersonFilters(options: SiteDiaryRecordsPageOptions) {
  if (!options.sbStommeReview) return [];
  const selected = diaryFilterCondition(options.sbStommeWorkerFilter, options.sbStommeWorkerFilters);
  const keys = typeof selected === "string" ? [selected] : (selected?.in ?? []);
  return keys.map(parseDiaryPersonKey).filter((person) => person !== null);
}

function isOrdinaryDiaryWork(work: string) {
  return work !== deviationDiaryLabel && work !== inspectionDiaryLabel;
}

async function loadZtcFilterRates(siteId: string): Promise<ZtcRateProject[]> {
  const site = await prisma.site.findUnique({
    where: { id: siteId },
    select: { siteDiaryRecordsMap: true },
  });
  const config = site?.siteDiaryRecordsMap;
  if (!config || typeof config !== "object" || Array.isArray(config)) return [];
  const otherSettings = (config as Record<string, any>).otherSettings;
  const projects = otherSettings?.ztcDefaultTaskRates?.projects;
  return Array.isArray(projects) ? (projects as ZtcRateProject[]) : [];
}

function withoutWorkFilter(options: SiteDiaryRecordsPageOptions) {
  return { ...options, workFilter: undefined };
}

function buildZtcWorkFilterWhere(workName: string) {
  const normalized = workName
    .trim()
    .toLocaleLowerCase("lv")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalized === "papilddetalas") {
    return { Works_Custom_1: "Papilddetāļas" };
  }

  if (normalized === "papilddarbi") {
    return {
      OR: [
        { Location: "Papilddarbi" },
        { Location_Custom_1: "Papilddarbi" },
        { Works_Custom_1: "Papilddarbi" },
      ],
    };
  }

  return {
    OR: [
      { Works: workName },
      {
        Works_Custom_1: "Papilddetāļas",
        Comments_Custom_2: {
          contains: `"mainWork":${JSON.stringify(workName)}`,
        },
      },
    ],
  };
}

function buildSiteDiaryListDateFilter(options: SiteDiaryRecordsPageOptions) {
  const dateFrom = options.dateFrom ? new Date(options.dateFrom) : null;
  const dateTo = options.dateTo ? new Date(options.dateTo) : null;
  const dateFilter: Record<string, Date> = {};
  if (dateFrom && !Number.isNaN(dateFrom.getTime())) {
    dateFrom.setHours(0, 0, 0, 0);
    dateFilter.gte = dateFrom;
  }
  if (dateTo && !Number.isNaN(dateTo.getTime())) {
    dateTo.setHours(23, 59, 59, 999);
    dateFilter.lte = dateTo;
  }
  return dateFilter;
}

function buildSiteDiaryListWhere(
  siteId: string,
  options: SiteDiaryRecordsPageOptions,
  useZtcRecords: boolean,
  documentRecordIds: string[] = [],
) {
  const andFilters: any[] = useZtcRecords ? [] : buildFimaDiaryFilterWhere(options);
  const dateFilter = buildSiteDiaryListDateFilter(options);
  if (Object.keys(dateFilter).length > 0) andFilters.push({ Date: dateFilter });

  if (useZtcRecords) {
    const work = compactFilterValue(options.workFilter);
    if (work) andFilters.push(buildZtcWorkFilterWhere(work));
  } else {
    const works = diaryFilterCondition(options.workFilter, options.workFilters);
    if (works) andFilters.push({
      Works: options.sbStommeReview && typeof works !== "string"
        ? { in: works.in.filter(isOrdinaryDiaryWork) }
        : works,
    });
  }
  const floorFilter = diaryFilterCondition(
    options.floorFilter,
    useZtcRecords ? undefined : options.floorFilters,
  );
  if (floorFilter) andFilters.push({ Location: floorFilter });

  const elementFilter = compactFilterValue(options.elementFilter);
  if (useZtcRecords && elementFilter)
    andFilters.push({ Location_Custom_1: elementFilter });

  const workerFilter = compactFilterValue(options.workerFilter);
  if (useZtcRecords && workerFilter) {
    const containsWorker = {
      contains: workerFilter,
      mode: "insensitive" as const,
    };
    andFilters.push({
      OR: [
        { originalUserComment: containsWorker },
        {
          User: {
            is: {
              OR: [{ firstName: containsWorker }, { lastName: containsWorker }],
            },
          },
        },
        {
          Worker: {
            is: { OR: [{ name: containsWorker }, { surname: containsWorker }] },
          },
        },
      ],
    });
  }
  const people = useZtcRecords ? [] : sbStommePersonFilters(options).map(({ kind, id }) =>
    kind === "worker" ? { workerId: id } : { userId: id, ...diaryOwnWorkWhere },
  );
  if (people.length) {
    andFilters.push(people.length === 1 ? people[0] : { OR: people });
  }

  const keyword = compactFilterValue(options.keyword);
  if (keyword) {
    const containsKeyword = { contains: keyword, mode: "insensitive" as const };
    const fimaNumber = useZtcRecords ? null : parseFimaDiaryNumber(keyword);
    const diaryNumber = useZtcRecords ? null : parseDiaryRecordId(keyword);
    andFilters.push({
      OR: [
        ...(!useZtcRecords ? buildFimaDocumentKeywordWhere(keyword, documentRecordIds) : []),
        ...(fimaNumber !== null ? [{ fimaNumber }] : []),
        ...(diaryNumber !== null ? [{ diaryNumber }] : []),
        { Works: containsKeyword },
        { Works_Custom_1: containsKeyword },
        { Works_Custom_2: containsKeyword },
        { Location: containsKeyword },
        { Location_Custom_1: containsKeyword },
        { Location_Custom_2: containsKeyword },
        { Comments: containsKeyword },
        { Comments_Custom_1: containsKeyword },
        { Comments_Custom_2: containsKeyword },
        { Units: containsKeyword },
        { originalUserComment: containsKeyword },
        {
          User: {
            is: {
              OR: [
                { firstName: containsKeyword },
                { lastName: containsKeyword },
              ],
            },
          },
        },
        {
          Worker: {
            is: {
              OR: [{ name: containsKeyword }, { surname: containsKeyword }],
            },
          },
        },
      ],
    });
  }

  return useZtcRecords
    ? {
        siteId,
        Date_Custom_2: { not: null },
        NOT: [{ Date: null }, { Works: null }, { Works: "" }],
        AND: [buildZtcNotCancelledWhere(), ...andFilters],
      }
    : {
        siteId,
        archivedAt: null,
        ...(andFilters.length > 0 ? { AND: andFilters } : {}),
      };
}

function buildDeviationDiaryWhere(
  siteId: string,
  organizationId: string,
  options: SiteDiaryRecordsPageOptions,
): Prisma.SbStommeDeviationWhereInput | null {
  const works = diaryFilterCondition(options.workFilter, options.workFilters);
  const includesDeviation = !works || (typeof works === "string"
    ? works === deviationDiaryLabel
    : works.in.includes(deviationDiaryLabel));
  if (!includesDeviation || diaryFilterCondition(options.floorFilter, options.floorFilters)) {
    return null;
  }
  const range = deviationDiaryDateRange(options.dateFrom, options.dateTo);
  const status = options.sbStommeDeviationStatus;
  const keyword = compactFilterValue(options.keyword);
  const normalizedKeyword = keyword?.toLocaleLowerCase("lv");
  const authorIds = sbStommePersonFilters(options).map(({ kind, id }) => deviationReporterId(kind, id));
  const workerId = authorIds.length > 1 ? { in: authorIds } : authorIds[0];
  const where: Prisma.SbStommeDeviationWhereInput = {
    siteId,
    organizationId,
    ...(workerId ? { workerId } : {}),
    ...(Object.keys(range).length ? { createdAt: range } : {}),
    ...(status === "open" ? { resolvedAt: null } : {}),
    ...(status === "resolved" ? { resolvedAt: { not: null } } : {}),
  };
  if (keyword && normalizedKeyword && !deviationDiaryLabel.toLocaleLowerCase("lv").includes(normalizedKeyword)) {
    const contains = { contains: keyword, mode: "insensitive" as const };
    const number = parseDeviationNumber(keyword);
    where.OR = [
      { description: contains },
      { forma2NonconformityDescription: contains },
      { proposedFix: contains },
      { reportedBy: contains },
      { projectAddress: contains },
      ...(number !== null ? [{ number }] : []),
      ...(deviationDiaryStatusLabels.lv.open.toLocaleLowerCase("lv").includes(normalizedKeyword)
        ? [{ resolvedAt: null }] : []),
      ...(deviationDiaryStatusLabels.lv.resolved.toLocaleLowerCase("lv").includes(normalizedKeyword)
        ? [{ resolvedAt: { not: null } }] : []),
    ];
  }
  return where;
}

function includesDiaryWorkRecords(options: SiteDiaryRecordsPageOptions) {
  const works = diaryFilterCondition(options.workFilter, options.workFilters);
  const selected = typeof works === "string" ? [works] : works?.in;
  return !selected || selected.some(isOrdinaryDiaryWork);
}

function buildInspectionDiaryWhere(
  siteId: string,
  organizationId: string,
  options: SiteDiaryRecordsPageOptions,
): Prisma.SbStommeInspectionWhereInput | null {
  const works = diaryFilterCondition(options.workFilter, options.workFilters);
  const includesInspection = !works || (typeof works === "string"
    ? works === inspectionDiaryLabel
    : works.in.includes(inspectionDiaryLabel));
  if (!includesInspection || diaryFilterCondition(options.floorFilter, options.floorFilters))
    return null;
  const range = diaryDateOnlyRange(options.dateFrom, options.dateTo);
  const status = options.sbStommeInspectionStatus;
  const keyword = compactFilterValue(options.keyword);
  const normalizedKeyword = keyword?.toLocaleLowerCase("lv");
  const people = sbStommePersonFilters(options).map(({ kind, id }) => ({ submittedByKind: kind, submittedById: id }));
  const where: Prisma.SbStommeInspectionWhereInput = {
    siteId,
    organizationId,
    ...(people.length > 1 ? { AND: [{ OR: people }] } : people[0]),
    ...(Object.keys(range).length ? { inspectionDate: range } : {}),
    ...(status === "pending" ? { approvedAt: null } : {}),
    ...(status === "approved" ? { approvedAt: { not: null } } : {}),
  };
  if (keyword && normalizedKeyword && !inspectionDiaryLabel.toLocaleLowerCase("lv").includes(normalizedKeyword)) {
    const contains = { contains: keyword, mode: "insensitive" as const };
    const number = parseInspectionNumber(keyword);
    const matchingProblems = inspectionProblemOptions()
      .filter(({ title }) => title.toLocaleLowerCase("lv").includes(normalizedKeyword));
    const problemIds = matchingProblems.filter(({ id }) => id !== "none").map(({ id }) => id);
    where.OR = [
      { description: contains },
      { supplier: contains },
      { submittedBy: contains },
      ...(number !== null ? [{ number }] : []),
      ...(problemIds.length ? [{ problems: { hasSome: problemIds } }] : []),
      ...(matchingProblems.some(({ id }) => id === "none") ? [{ problems: { isEmpty: true } }] : []),
      ...("gaida apstiprinājumu".includes(normalizedKeyword) ? [{ approvedAt: null }] : []),
      ...("apstiprināta".includes(normalizedKeyword) ? [{ approvedAt: { not: null } }] : []),
    ];
  }
  return where;
}

export async function getConstructionDiarySnapshot(siteId:string,options:ConstructionDiarySnapshotOptions = {}) {
  const user=await requireUser();
  const access=await requireConstructionProjectAccess(user.id,siteId);
  return readConstructionDiarySnapshot(siteId,access.organizationId,options);
}

export async function getConstructionDiaryFilterOptions(
  siteId: string,
  options: { sbStommeReview?: boolean } = {},
) {
  const trace = createPerfTrace({
    route: "action.siteDiary.filterOptions",
    category: "action",
    siteId,
  });
  try {
    const user = await trace.measure("auth", requireUser);
    const sbStommeAccess = options.sbStommeReview
      ? await requireSbStommeDiaryAccess(prisma, siteId, user.id, trace)
      : null;
    const organizationId = sbStommeAccess?.site.organizationId
      ?? (await requireConstructionProjectAccess(user.id, siteId)).organizationId;
    const where = {
      siteId,
      ...(options.sbStommeReview
        ? diaryRecordVisibility(organizationId)
        : { organizationId, archivedAt: null }),
    };
    const [works, locations, workers] = await trace.measure("filterOptions", () => Promise.all([
      prisma.sitediaryrecords.groupBy({
        by: ["Works"],
        where: { ...where, Works: { not: null } },
      }),
      !sbStommeAccess ? prisma.sitediaryrecords.groupBy({
        by: ["Location"],
        where: { ...where, Location: { not: null } },
      }) : undefined,
      sbStommeAccess ? readDiaryPeople(prisma, siteId, organizationId,
        !sbStommeAccess.site.organization?.orgLanguage || sbStommeAccess.site.organization.orgLanguage === "lv") : undefined,
    ]));
    trace.end({ status: 200 });
    return {
      works: works.flatMap(({ Works }) => Works?.trim() ? [Works.trim()] : []),
      locations: sbStommeAccess
        ? getDefaultConstructionDiaryLocations(sbStommeAccess.site.siteDiaryRecordsMap)
        : (locations ?? []).flatMap(({ Location }) => Location?.trim() ? [Location.trim()] : []),
      ...(workers ? { workers } : {}),
    };
  } catch (error) {
    trace.fail(error, { status: 500 });
    throw error;
  }
}

export async function getLimeniDiarySnapshot(siteId: string, options: { ids?: string[]; media?: boolean } = {}) {
  const user = await requireUser();
  const site = await orgCheck(user.id, siteId);
  if (!site || !hasInlineDiaryPhotos(site.organizationId)) throw new Error("Access denied");
  const [records, mediaPhotos] = await Promise.all([
    options.ids?.length === 0 ? [] : prisma.sitediaryrecords.findMany({
      where: { siteId, organizationId: site.organizationId, archivedAt: null, ...(options.ids ? { id: { in: options.ids } } : {}) },
      orderBy: [{ Date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      select: constructionDiaryListSelect,
    }),
    options.media === false ? [] : prisma.photos.findMany({
      where: {
        siteId, organizationId: site.organizationId,
        AND: [siteDiaryPhotoPurposeWhere()],
        OR: [{ AND: [{ URL: { not: null } }, { URL: { not: "" } }] }, { AND: [{ fileUrl: { not: null } }, { fileUrl: { not: "" } }] }],
      },
      select: { Date: true, Comment: true, Location: true, URL: true, fileUrl: true },
    }),
  ]);
  return { rows: records.map(mapConstructionDiaryListRecord), mediaPhotos };
}

export async function getSiteDiaryRecordsPage(
  siteId: string,
  options: SiteDiaryRecordsPageOptions = {},
): Promise<{
  rows: SiteDiaryPageRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}> {
  if (!siteId) throw new Error("Missing siteId");

  const page = normalizeSiteDiaryPage(options.page);
  const pageSize = normalizeSiteDiaryPageSize(options.pageSize);
  const trace = createPerfTrace({
    route: "action.siteDiary.recordsPage",
    category: "action",
    siteId,
  });
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId, options);
  const ztcWorkFilter = useZtcRecords
    ? compactFilterValue(options.workFilter)
    : null;
  const where = buildSiteDiaryListWhere(
    siteId,
    ztcWorkFilter ? withoutWorkFilter(options) : options,
    useZtcRecords,
  );
  const orderBy = useZtcRecords
    ? [
        { Date: "desc" as const },
        { Date_Custom_1: "desc" as const },
        { createdAt: "desc" as const },
        { id: "desc" as const },
      ]
    : [
        { Date: "desc" as const },
        { createdAt: "desc" as const },
        { id: "desc" as const },
      ];
  const skip = (page - 1) * pageSize;

  try {
    if (useZtcRecords && ztcWorkFilter) {
      const [allRecords, defaultRates] = await trace.measure(
        "recordsPageConfiguredWorkQuery",
        () =>
          Promise.all([
            prisma.ztcRecords.findMany({
              where,
              orderBy,
              select: ztcDiaryListSelect,
            }),
            loadZtcFilterRates(siteId),
          ]),
      );
      const matchingRecords = allRecords.filter((row) =>
        ztcRowMatchesConfiguredWorkFilter(row, ztcWorkFilter, defaultRates),
      );
      const totalCount = matchingRecords.length;
      const rows = matchingRecords
        .slice(skip, skip + pageSize)
        .map(mapZtcDiaryListRecord);
      const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

      trace.end({
        status: 200,
        extra: { returnedCount: rows.length, totalCount, page, pageSize },
      });
      return { rows, totalCount, page, pageSize, totalPages };
    }

    const sbStommeAccess =
      !useZtcRecords && options.sbStommeReview === true
        ? await requireSbStommeDiaryAccess(
            prisma,
            siteId,
            (await trace.measure("auth", () => requireUser())).id,
            trace,
          )
        : null;
    const scopedWhere = sbStommeAccess
      ? {
          ...where,
          ...diaryRecordVisibility(sbStommeAccess.site.organizationId),
        }
      : where;
    const readWorkRows = async (offset: number, take: number): Promise<SiteDiaryPageRow[]> => {
      const [records, state] = await Promise.all([
        prisma.sitediaryrecords.findMany({
          where: scopedWhere,
          orderBy,
          skip: offset,
          take,
          select: {
            ...constructionDiaryListSelect,
            ...(sbStommeAccess ? diaryReviewFields : {}),
          },
        }),
        sbStommeAccess
          ? trace.measure("forma2Positions", () => readStoredState(siteId))
          : undefined,
      ]);
      if (!sbStommeAccess || !state) return records.map(mapConstructionDiaryListRecord);
      const positionFor = createSbStommeDiaryPositionLookup(state, sbStommeAccess.site.siteDiaryRecordsMap);
      const entries = records.map((record) => {
        const position = positionFor(record);
        return { record, position, plan: readSbStommeForma2WorkPlan(position) };
      });
      const costs = await trace.measure("diaryCosts", () =>
        readSbStommeDiaryCosts(prisma, sbStommeAccess.site, state, entries),
      );
      return entries.map(({ record, position, plan }) => {
        const row = mapConstructionDiaryListRecord(record);
        const review = readSbStommeLegacyReview(record, sbStommeAccess.canManageTeam);
        const timeRange = diaryWorkTimeRange(record);
        const person = diaryPerson(record,
          !sbStommeAccess.site.organization?.orgLanguage || sbStommeAccess.site.organization.orgLanguage === "lv");
        return {
          ...row,
          sbStommeActualCost: costs.get(record.id) ?? null,
          createdBy: record.workerId && person ? person.label : row.createdBy,
          ...(person ? { sbStommePerson: person } : {}),
          ...(review ? { sbStommeReview: review } : {}),
          ...(plan ? { sbStommePlan: plan } : {}),
          ...(position?.code ? { sbStommePositionCode: position.code } : {}),
          ...(timeRange
            ? { sbStommeTimeRange: `${timeRange.start}–${timeRange.end}` }
            : {}),
        };
      });
    };
    const readWorkCount = () => prisma.sitediaryrecords.count({ where: scopedWhere });
    const deviationWhere = sbStommeAccess
      ? buildDeviationDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const inspectionWhere = sbStommeAccess
      ? buildInspectionDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const sources: DiaryPageSource<SiteDiaryPageRow>[] = [];
    if (sbStommeAccess) {
      if (includesDiaryWorkRecords(options)) {
        sources.push({ count: readWorkCount, read: readWorkRows });
      }
      if (deviationWhere) {
        sources.push({
          count: () => prisma.sbStommeDeviation.count({ where: deviationWhere }),
          read: async (offset, take) => {
            const records = await prisma.sbStommeDeviation.findMany({
              where: deviationWhere,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip: offset,
              take,
              select: deviationDiarySelect,
            });
            return records.map(record => mapDeviationDiaryRow(record, sbStommeAccess.canManageTeam));
          },
        });
      }
      if (inspectionWhere) {
        sources.push({
          count: () => prisma.sbStommeInspection.count({ where: inspectionWhere }),
          read: async (offset, take) => {
            const records = await prisma.sbStommeInspection.findMany({
              where: inspectionWhere,
              orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
              skip: offset,
              take,
              select: inspectionDiarySelect,
            });
            return records.map(record => mapInspectionDiaryRow(record, sbStommeAccess.canManageTeam));
          },
        });
      }
    }

    const [pageRows, totalCount] = await trace.measure("recordsPageQuery", () =>
      useZtcRecords
        ? Promise.all([
            prisma.ztcRecords.findMany({
              where,
              orderBy,
              skip,
              take: pageSize,
              select: ztcDiaryListSelect,
            }).then((records) => records.map(mapZtcDiaryListRecord)),
            prisma.ztcRecords.count({ where }),
          ])
        : sbStommeAccess
          ? readCombinedDiaryPage(sources, skip, pageSize)
          : Promise.all([readWorkRows(skip, pageSize), readWorkCount()]),
    );
    let rows: SiteDiaryPageRow[] = pageRows;
    if (!useZtcRecords && rows.some(row => row.fimaCollaboration?.examples?.entries.length)) {
      const user = await requireUser();
      const site = await orgCheck(user.id, siteId);
      if (!site || !site.organizationId) throw new Error("Nav piekļuves projektam.");
      rows = await withFimaExampleSources(site.organizationId, rows);
    }
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    trace.end({
      status: 200,
      extra: {
        returnedCount: rows.length,
        totalCount,
        page,
        pageSize,
      },
    });

    return { rows, totalCount, page, pageSize, totalPages };
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: { page, pageSize },
    });
    throw error;
  }
}

export async function getSiteDiaryMediaOnlyDays(
  siteId: string,
  options: SiteDiaryRecordsPageOptions = {},
) {
  if (!siteId) throw new Error("Missing siteId");

  const trace = createPerfTrace({
    route: "action.siteDiary.mediaOnlyDays",
    category: "action",
    siteId,
  });
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId, options);
  const ztcWorkFilter = useZtcRecords
    ? compactFilterValue(options.workFilter)
    : null;
  const dateFilter = buildSiteDiaryListDateFilter(options);
  const photoWhere: any = {
    siteId,
    Date: Object.keys(dateFilter).length > 0 ? dateFilter : { not: null },
    AND: [siteDiaryPhotoPurposeWhere()],
    OR: [
      { AND: [{ URL: { not: null } }, { URL: { not: "" } }] },
      { AND: [{ fileUrl: { not: null } }, { fileUrl: { not: "" } }] },
    ],
  };

  const locationFilter = diaryFilterCondition(options.floorFilter, options.floorFilters);
  if (locationFilter && !useZtcRecords) {
    photoWhere.Location = locationFilter;
  }

  const keyword = compactFilterValue(options.keyword);
  if (keyword) {
    const containsKeyword = { contains: keyword, mode: "insensitive" as const };
    photoWhere.AND = [
      ...(photoWhere.AND ?? []),
      {
        OR: [{ Comment: containsKeyword }, { Location: containsKeyword }],
      },
    ];
  }

  try {
    const sbStommeAccess = !useZtcRecords && options.sbStommeReview === true
      ? await requireSbStommeDiaryAccess(prisma, siteId, (await requireUser()).id, trace)
      : null;
    if (sbStommeAccess && sbStommePersonFilters(options).length) {
      trace.end({ status: 200, extra: { returnedCount: 0 } });
      return [];
    }
    const deviationWhere = sbStommeAccess
      ? buildDeviationDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const inspectionWhere = sbStommeAccess
      ? buildInspectionDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const [photos, records, defaultRates, deviations, inspections] = await trace.measure(
      "mediaOnlyDaysQuery",
      () =>
        Promise.all([
          photoStoreForFlow(useZtcRecords).findMany({
            where: photoWhere,
            orderBy: { Date: "desc" },
            select: {
              Date: true,
              Comment: true,
              Location: true,
            },
          }),
          useZtcRecords
            ? prisma.ztcRecords.findMany({
                where: buildSiteDiaryListWhere(
                  siteId,
                  ztcWorkFilter ? withoutWorkFilter(options) : options,
                  true,
                ),
                select: {
                  Date: true,
                  Date_Custom_1: true,
                  Location: true,
                  Location_Custom_1: true,
                  Works: true,
                  Works_Custom_1: true,
                  Comments_Custom_2: true,
                  Units: true,
                },
              })
            : prisma.sitediaryrecords.findMany({
                where: {
                  ...buildSiteDiaryListWhere(siteId, options, false),
                  ...(sbStommeAccess ? diaryRecordVisibility(sbStommeAccess.site.organizationId) : {}),
                },
                select: { Date: true, Date_Custom_1: true },
              }),
          useZtcRecords && ztcWorkFilter
            ? loadZtcFilterRates(siteId)
            : Promise.resolve([]),
          deviationWhere ? prisma.sbStommeDeviation.findMany({ where: deviationWhere, select: { createdAt: true } }) : [],
          inspectionWhere ? prisma.sbStommeInspection.findMany({ where: inspectionWhere, select: { inspectionDate: true } }) : [],
        ]),
    );
    const filteredRecords =
      useZtcRecords && ztcWorkFilter
        ? records.filter((row) =>
            ztcRowMatchesConfiguredWorkFilter(row, ztcWorkFilter, defaultRates),
          )
        : records;

    const recordDays = new Set<string>();
    filteredRecords.forEach((record) => {
      const dateKey = toLocalDayISOFromDate(record.Date);
      if (dateKey) recordDays.add(dateKey);
      const customDateKey = toLocalDayISOFromDate(record.Date_Custom_1);
      if (customDateKey) recordDays.add(customDateKey);
    });
    for (const { createdAt } of deviations) {
      recordDays.add(deviationDiaryDate(createdAt).toISOString().slice(0, 10));
    }
    for (const { inspectionDate } of inspections) {
      recordDays.add(inspectionDate.toISOString().slice(0, 10));
    }

    const summariesByDay = new Map<
      string,
      {
        key: string;
        date: Date;
        photoCount: number;
        latestPhotoDate: Date;
        searchableText: string;
        hasDiaryRecords: boolean;
      }
    >();

    photos.forEach((photo) => {
      const dateKey = toLocalDayISOFromDate(photo.Date);
      if (!dateKey || !photo.Date) return;

      const date =
        photo.Date instanceof Date ? photo.Date : new Date(photo.Date);
      const existing = summariesByDay.get(dateKey);
      if (!existing) {
        summariesByDay.set(dateKey, {
          key: dateKey,
          date,
          photoCount: 1,
          latestPhotoDate: date,
          searchableText: [photo.Comment, photo.Location]
            .filter(Boolean)
            .join(" "),
          hasDiaryRecords: recordDays.has(dateKey),
        });
        return;
      }

      existing.photoCount += 1;
      existing.searchableText = [
        existing.searchableText,
        photo.Comment,
        photo.Location,
      ]
        .filter(Boolean)
        .join(" ");
      if (date.getTime() > existing.latestPhotoDate.getTime()) {
        existing.latestPhotoDate = date;
      }
    });

    const days = Array.from(summariesByDay.values()).sort(
      (a, b) => b.latestPhotoDate.getTime() - a.latestPhotoDate.getTime(),
    );

    trace.end({
      status: 200,
      extra: {
        returnedCount: days.length,
        photoCount: photos.length,
      },
    });

    return days;
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: {
        dateFrom: options.dateFrom ? String(options.dateFrom) : null,
        dateTo: options.dateTo ? String(options.dateTo) : null,
      },
    });
    throw error;
  }
}

export async function getSitediaryRecordsBySiteIdForExcel(
  siteId: string,
  options: SiteDiaryRecordsPageOptions = {},
) {
  if (!siteId) throw new Error("Missing siteId");

  const trace = createPerfTrace({
    route: "action.siteDiary.exportExcel",
    category: "action",
    siteId,
  });
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId, options);
  const ztcWorkFilter = useZtcRecords
    ? compactFilterValue(options.workFilter)
    : null;
  const searchSite = !useZtcRecords && !options.sbStommeReview && options.keyword?.trim()
    ? await prisma.site.findUnique({ where: { id: siteId }, select: { organizationId: true } })
    : null;
  const documentRecordIds = searchSite?.organizationId
    ? await findFimaDocumentRecordIds(searchSite.organizationId, options.keyword, siteId)
    : [];
  const where = buildSiteDiaryListWhere(
    siteId,
    ztcWorkFilter ? withoutWorkFilter(options) : options,
    useZtcRecords,
    documentRecordIds,
  );
  const select = useZtcRecords
    ? {
        id: true,
        createdAt: true,
        Date: true,
        Date_Custom_1: true,
        Date_Custom_2: true,

        Location: true,
        Location_Custom_1: true,
        Location_Custom_2: true,

        Works: true,
        Works_Custom_1: true,
        Works_Custom_2: true,

        Comments: true,
        Comments_Custom_1: true,
        Comments_Custom_2: true,

        Units: true,
        Amounts: true,
        WorkersInvolved: true,
        TimeInvolved: true,
        pausedAt: true,
        pauseIntervals: true,
        originalUserComment: true,

        User: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        Worker: {
          select: {
            name: true,
            surname: true,
          },
        },
      }
    : {
        id: true,
        fimaNumber: true,
        diaryNumber: true,
        createdAt: true,
        Date: true,
        Date_Custom_1: true,
        Date_Custom_2: true,

        Location: true,
        Location_Custom_1: true,
        Location_Custom_2: true,

        Works: true,
        Works_Custom_1: true,
        Works_Custom_2: true,

        Comments: true,
        Comments_Custom_1: true,
        Comments_Custom_2: true,

        Units: true,
        Amounts: true,
        WorkersInvolved: true,
        TimeInvolved: true,
        Photos: true,
        BISId: true,
        bisStatus: true,
        originalUserComment: true,
        originalAudioUrl: true,

        User: {
          select: {
            firstName: true,
            lastName: true,
          },
        },
        Worker: {
          select: {
            name: true,
            surname: true,
          },
        },
      };
  const query = {
    where,
    orderBy: [{ Date: "asc" as const }],
    select,
  };

  try {
    const sbStommeAccess = !useZtcRecords && options.sbStommeReview
      ? await requireSbStommeDiaryAccess(prisma, siteId, (await requireUser()).id, trace)
      : null;
    const onlyRegisters = sbStommeAccess && !includesDiaryWorkRecords(options);
    const deviationWhere = sbStommeAccess
      ? buildDeviationDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const inspectionWhere = sbStommeAccess
      ? buildInspectionDiaryWhere(siteId, sbStommeAccess.site.organizationId, options)
      : null;
    const [records, deviations, inspections] = await trace.measure("recordsQuery", () => Promise.all([
      useZtcRecords
        ? prisma.ztcRecords.findMany(query)
        : onlyRegisters ? [] : prisma.sitediaryrecords.findMany({
          ...query,
          where: sbStommeAccess ? { ...where, ...diaryRecordVisibility(sbStommeAccess.site.organizationId) } : where,
        }),
      deviationWhere ? prisma.sbStommeDeviation.findMany({
        where: deviationWhere,
        select: deviationDiarySelect,
      }) : [],
      inspectionWhere ? prisma.sbStommeInspection.findMany({
        where: inspectionWhere,
        select: inspectionDiarySelect,
      }) : [],
    ]));
    const defaultRates =
      useZtcRecords && ztcWorkFilter ? await loadZtcFilterRates(siteId) : [];
    const exportRecords =
      useZtcRecords && ztcWorkFilter
        ? records.filter((row) =>
            ztcRowMatchesConfiguredWorkFilter(row, ztcWorkFilter, defaultRates),
          )
        : records;

    const formatCreatorName = (
      firstName: string | null | undefined,
      lastName: string | null | undefined,
    ): string => {
      const parts: string[] = [];
      if (firstName) parts.push(firstName);
      if (lastName) parts.push(lastName);
      return parts.join(" ");
    };

    const rows = exportRecords.map((rec) => {
      let createdBy = "";

      if (sbStommeAccess && rec.Worker) {
        createdBy = formatCreatorName(rec.Worker.name, rec.Worker.surname);
      }
      if (!createdBy) {
        if (rec.User) {
          createdBy = formatCreatorName(rec.User.firstName, rec.User.lastName);
        } else if (rec.Worker) {
          createdBy = formatCreatorName(rec.Worker.name, rec.Worker.surname);
        }
      }
      if (!createdBy) {
        createdBy = getCreatorNameFromOriginalComment(rec.originalUserComment);
      }

      return {
        id: rec.id,
        ...("fimaNumber" in rec ? { fimaNumber: rec.fimaNumber } : {}),
        ...("diaryNumber" in rec && typeof rec.diaryNumber === "number"
          ? { diaryNumber: rec.diaryNumber }
          : {}),
        createdAt: rec.createdAt,
        Date: rec.Date,
        Date_Custom_1: rec.Date_Custom_1,
        Date_Custom_2: rec.Date_Custom_2,

        Location: rec.Location || "",
        Location_Custom_1: rec.Location_Custom_1 || "",
        Location_Custom_2: rec.Location_Custom_2 || "",

        Works: rec.Works || "",
        Works_Custom_1: rec.Works_Custom_1 || "",
        Works_Custom_2: rec.Works_Custom_2 || "",

        Comments: rec.Comments || "",
        Comments_Custom_1: rec.Comments_Custom_1 || "",
        Comments_Custom_2: rec.Comments_Custom_2 || "",

        Units: rec.Units || "",
        Amounts: rec.Amounts?.toString() || "",
        WorkersInvolved: rec.WorkersInvolved?.toString() || "",
        TimeInvolved: rec.TimeInvolved?.toString() || "",
        pausedAt: "pausedAt" in rec ? rec.pausedAt || null : null,
        pauseIntervals:
          "pauseIntervals" in rec ? (rec.pauseIntervals ?? []) : [],

        Photos: rec.Photos ?? [],
        BISId: rec.BISId || null,
        bisStatus: rec.bisStatus || null,
        originalUserComment: rec.originalUserComment || "",
        originalAudioUrl: rec.originalAudioUrl || "",

        createdBy: createdBy || "N/A",
      };
    });

    const exportRows = (deviations.length || inspections.length) && sbStommeAccess
      ? [...rows,
          ...deviations.map(record => mapDeviationDiaryRow(record, sbStommeAccess.canManageTeam)),
          ...inspections.map(record => mapInspectionDiaryRow(record, sbStommeAccess.canManageTeam)),
        ]
          .sort((a, b) => compareDiaryPageItems(b, a))
      : rows;
    trace.end({
      status: 200,
      extra: { returnedCount: exportRows.length },
    });

    return exportRows;
  } catch (error) {
    trace.fail(error, { status: 500 });
    throw error;
  }
}

export type BisPerformedWorkMaterialSelection = {
  constructionMaterialId: string;
  quantity: number;
};

export type BisPerformedWorkAttachmentSelection = {
  url: string;
};

async function fetchBisPagedList(
  urlBase: string,
  accessToken: string,
): Promise<any[]> {
  const allRows: any[] = [];
  let page = 1;
  const pageSize = 100;

  while (true) {
    const separator = urlBase.includes("?") ? "&" : "?";
    const pagedUrl = `${urlBase}${separator}page[number]=${page}&page[size]=${pageSize}`;
    logBisGetRequest("fetch paged list", pagedUrl);
    const res = await bisFetch(urlBase, pagedUrl, {
      headers: {
        Accept: "application/vnd.api+json",
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      throw new Error(
        json?.errors?.[0]?.detail ||
          json?.error ||
          "Failed to fetch BIS paged list",
      );
    }

    const rows = Array.isArray(json?.data) ? json.data : [];
    if (!rows.length) break;

    allRows.push(...rows);

    const hasNextPage = Boolean(json?.links?.next);
    if (!hasNextPage && rows.length < pageSize) {
      break;
    }

    page += 1;
  }

  return allRows;
}

async function fetchBisRelatedResource(
  relatedUrl: string,
  accessToken: string,
  baseUrl: string,
): Promise<any | null> {
  if (!relatedUrl) return null;

  const url = relatedUrl.startsWith("http")
    ? relatedUrl
    : `${baseUrl}${relatedUrl.startsWith("/") ? relatedUrl : `/${relatedUrl}`}`;
  logBisGetRequest("fetch related resource", url);

  const res = await bisFetch(baseUrl, url, {
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    return null;
  }

  return json?.data ?? null;
}

export async function getBisCaseAvailableMaterials(siteId: string) {
  const trace = createPerfTrace({
    route: "action.siteDiary.getBisCaseAvailableMaterials",
    category: "action",
    siteId,
  });
  let bisCaseForLog: string | undefined;

  try {
    const {
      accessToken,
      bisCaseId: bisCase,
      site,
    } = await trace.measure("bisAccess", () =>
      requireBisAccessTokenForSite(siteId),
    );
    bisCaseForLog = bisCase;

    const baseUrl = getBisBaseUrl();
    const caseConstructionRoundId = site.bisConstructionRoundId;

    // 12I7-136: available received construction products for adding into performed works.
    // This endpoint already includes all available rows for the current case context.
    const receivedProductsUrl = caseConstructionRoundId
      ? `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/available_received_construction_products?filter[case_construction_round_id_eq]=${encodeURIComponent(caseConstructionRoundId)}`
      : `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/available_received_construction_products`;
    const availableReceivedItems = await trace.measure(
      "availableReceivedProducts",
      () => fetchBisPagedList(receivedProductsUrl, accessToken),
    );
    const measureRows = await trace.measure("measureClassifiers", () =>
      fetchBisPagedList(
        `${baseUrl}/bisp/api/portal/classifiers?filter[typ_eq]=character_measures`,
        accessToken,
      ),
    );
    const measurementNameByCode = new Map<string, string>();
    for (const row of measureRows) {
      const code =
        row?.attributes?.code == null ? "" : String(row.attributes.code);
      const name =
        row?.attributes?.name == null ? "" : String(row.attributes.name);
      if (code && name) {
        measurementNameByCode.set(code, name);
      }
    }

    const resolvedReceivedItems = await trace.measure("receivedDetails", () =>
      Promise.all(
        availableReceivedItems.map(async (item: any) => {
          const attributes = item?.attributes ?? {};
          const detailRelatedUrl =
            item?.relationships?.detail?.links?.related ?? null;
          const constructionMaterialRelatedUrl =
            item?.relationships?.construction_material?.links?.related ?? null;
          const detailData =
            attributes?.construction_material_id == null ||
            attributes?.quantity == null
              ? await fetchBisRelatedResource(
                  detailRelatedUrl,
                  accessToken,
                  baseUrl,
                )
              : null;
          const detailAttributes = detailData?.attributes ?? {};

          const directMaterialId =
            attributes?.construction_material_id ??
            detailAttributes?.construction_material_id ??
            null;

          const parsedMaterialIdFromRelation =
            typeof constructionMaterialRelatedUrl === "string"
              ? (constructionMaterialRelatedUrl.match(
                  /\/construction_materials\/([^/?#]+)/,
                )?.[1] ?? null)
              : null;

          const constructionMaterialId =
            directMaterialId == null
              ? parsedMaterialIdFromRelation
              : String(directMaterialId);
          const quantityRaw =
            attributes?.quantity == null
              ? (detailAttributes?.quantity ?? null)
              : attributes.quantity;

          const measurementRaw =
            attributes?.measurement_unit == null
              ? attributes?.measurement == null
                ? detailAttributes?.measurement_unit == null
                  ? detailAttributes?.measurement == null
                    ? null
                    : String(detailAttributes.measurement)
                  : String(detailAttributes.measurement_unit)
                : String(attributes.measurement)
              : String(attributes.measurement_unit);
          const measurementUnit =
            measurementRaw == null
              ? null
              : (measurementNameByCode.get(measurementRaw) ?? measurementRaw);

          return {
            id: item?.id ?? null,
            constructionMaterialId,
            quantity: quantityRaw == null ? 0 : Number(quantityRaw),
            materialName:
              attributes?.material_name ?? attributes?.material_kind ?? null,
            measurementUnit,
            caseConstructionRoundId:
              attributes?.case_construction_round_id ?? null,
          };
        }),
      ),
    );

    if (shouldLogVerboseBisApi()) {
      console.log(
        "[SiteDiary BIS] Available received construction products loaded",
        {
          siteId,
          bisCase,
          caseConstructionRoundId,
          endpoint: receivedProductsUrl,
          count: availableReceivedItems.length,
          sample: resolvedReceivedItems.slice(0, 3),
        },
      );
    }

    // Build metadata (label/unit) and total delivered quantity by construction_material_id.
    const approvedMaterialMeta = new Map<
      string,
      { label: string; measurementUnit: string | null }
    >();
    const deliveredByMaterial = new Map<string, number>();

    for (const item of resolvedReceivedItems) {
      const constructionMaterialId = String(item?.constructionMaterialId ?? "");
      if (!constructionMaterialId) continue;

      const deliveredQuantity = Number(item?.quantity ?? 0);
      const measurementUnit =
        item?.measurementUnit == null ? null : String(item.measurementUnit);
      const label = item?.materialName ?? `Material #${constructionMaterialId}`;

      if (!approvedMaterialMeta.has(constructionMaterialId)) {
        approvedMaterialMeta.set(constructionMaterialId, {
          label: String(label),
          measurementUnit,
        });
      }

      deliveredByMaterial.set(
        constructionMaterialId,
        (deliveredByMaterial.get(constructionMaterialId) ?? 0) +
          deliveredQuantity,
      );
    }

    // 12I7-184: used materials list (quantity already used in logbook records)
    const availableItems = await trace.measure("availableUsedMaterials", () =>
      fetchBisPagedList(
        `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/available_used_materials`,
        accessToken,
      ),
    );
    if (shouldLogVerboseBisApi()) {
      console.log("[SiteDiary BIS] Available used materials loaded", {
        siteId,
        bisCase,
        count: availableItems.length,
        sample: availableItems.slice(0, 3).map((item: any) => ({
          id: item?.id ?? null,
          construction_material_id:
            item?.attributes?.construction_material_id ?? null,
          quantity: item?.attributes?.quantity ?? null,
        })),
      });
    }

    const usedByMaterial = new Map<string, number>();
    for (const item of availableItems) {
      const materialId = String(
        item?.attributes?.construction_material_id ?? "",
      );
      if (!materialId) continue;

      usedByMaterial.set(
        materialId,
        (usedByMaterial.get(materialId) ?? 0) +
          Number(item?.attributes?.quantity ?? 0),
      );
    }

    // Remaining = approved delivered (12I7-092 detail.quantity) - used (12I7-184 quantity)
    const results = Array.from(deliveredByMaterial.entries())
      .map(([materialId, deliveredQuantity]) => {
        if (!approvedMaterialMeta.has(materialId)) return null;

        const meta = approvedMaterialMeta.get(materialId)!;
        const usedQuantity = usedByMaterial.get(materialId) ?? 0;
        const remaining = Math.max(0, deliveredQuantity - usedQuantity);

        return {
          id: materialId,
          label: meta.label,
          measurementUnit: meta.measurementUnit,
          deliveredQuantity: Number(deliveredQuantity.toFixed(3)),
          usedQuantity: Number(usedQuantity.toFixed(3)),
          availableQuantity: Number(remaining.toFixed(3)),
        };
      })
      .filter((item: any) => item && item.availableQuantity > 0)
      .sort((a: any, b: any) => String(a.label).localeCompare(String(b.label)));

    if (shouldLogVerboseBisApi()) {
      console.log("[SiteDiary BIS] Final materials prepared for dialog", {
        siteId,
        bisCase,
        deliveredMaterialCount: deliveredByMaterial.size,
        usedMaterialCount: usedByMaterial.size,
        finalCount: results.length,
        sample: results.slice(0, 5),
      });
    }

    trace.end({
      status: 200,
      extra: {
        bisCase,
        receivedCount: availableReceivedItems.length,
        usedCount: availableItems.length,
        resultCount: results.length,
      },
    });

    return results;
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: { bisCase: bisCaseForLog },
    });
    throw error;
  }
}

export async function getSiteGalleryAttachments(siteId: string) {
  if (!siteId) return [];

  const user = await requireUser();
  const site = await orgCheck(user.id, siteId);
  if (!site || !site.organizationId) throw new Error("Project access denied");
  const photoStore = await getSitePhotoStore({ siteId, organizationId: site.organizationId });
  const photos = await photoStore.findMany({
    where: {
      siteId,
      AND: [siteDiaryPhotoPurposeWhere()],
      OR: [{ fileUrl: { not: null } }, { URL: { not: null } }],
    },
    orderBy: { Date: "desc" },
    take: 200,
    select: {
      id: true,
      fileUrl: true,
      URL: true,
      Date: true,
      Comment: true,
    },
  });

  return photos
    .map((photo) => ({
      id: photo.id,
      url: photo.fileUrl || photo.URL || "",
      date: photo.Date,
      comment: photo.Comment,
    }))
    .filter((photo) => Boolean(photo.url));
}

export async function getBisAvailableResponsiblePersons(siteId: string) {
  if (!siteId) return [];

  const { accessToken, bisCaseId: bisCase } =
    await requireBisAccessTokenForSite(siteId);
  const baseUrl = getBisBaseUrl();
  const responsiblePersonsUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/available_responsible_persons`;
  logBisGetRequest(
    "fetch available responsible persons",
    responsiblePersonsUrl,
  );
  const res = await bisFetch(baseUrl, responsiblePersonsUrl, {
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to fetch available BIS responsible persons",
    );
  }

  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows
    .map((item: any) => ({
      id: String(item?.id ?? ""),
      personId:
        item?.attributes?.person_id == null
          ? null
          : Number(item.attributes.person_id),
      fullName:
        item?.attributes?.person_full_name == null
          ? null
          : String(item.attributes.person_full_name),
      role:
        item?.attributes?.role == null ? null : String(item.attributes.role),
      responsiblePersonId:
        item?.attributes?.responsible_person_id == null
          ? null
          : Number(item.attributes.responsible_person_id),
      responsiblePersonType:
        item?.attributes?.responsible_person_type == null
          ? null
          : String(item.attributes.responsible_person_type),
    }))
    .filter(
      (item: any) =>
        item.responsiblePersonId != null && item.responsiblePersonType != null,
    );
}

async function resolveBisResponsiblePersonForCase(
  baseUrl: string,
  bisCase: string,
  accessToken: string,
) {
  const responsiblePersonsUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/available_responsible_persons`;
  logBisGetRequest("resolve responsible persons", responsiblePersonsUrl);
  const res = await bisFetch(baseUrl, responsiblePersonsUrl, {
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to load BIS responsible persons",
    );
  }

  const people = Array.isArray(json?.data) ? json.data : [];
  if (!people.length) {
    throw new Error("No available responsible persons found in BIS case");
  }

  const preferredRoles = new Set([
    "responsible_construction_manager",
    "responsible_construction_manager_substitute",
    "construction_manager",
    "contract_construction_manager",
    "construction_performer",
  ]);

  const byRole = people.find((item: any) =>
    preferredRoles.has(String(item?.attributes?.role ?? "")),
  );
  const fallback = people[0];
  const selected = byRole ?? fallback;
  const responsiblePersonId = selected?.attributes?.responsible_person_id;
  const responsiblePersonType = selected?.attributes?.responsible_person_type;

  if (responsiblePersonId == null || responsiblePersonType == null) {
    throw new Error("BIS responsible person entry is missing id or type");
  }

  return {
    responsiblePersonId: Number(responsiblePersonId),
    responsiblePersonType: String(responsiblePersonType),
  };
}

export async function sendSiteDiaryRecordToBis(
  recordId: string,
  options?: {
    projectDocumentIds?: string[];
    estimatePositionId?: string | null;
    materials?: BisPerformedWorkMaterialSelection[];
    attachments?: BisPerformedWorkAttachmentSelection[];
    eventDate?: string;
    eventDateTo?: string;
    worksDescription?: string;
    amount?: number | null;
    measurement?: string;
    quantityUnit?: string;
    responsiblePersonId?: number;
    responsiblePersonType?: string;
  },
) {
  if (!recordId) throw new Error("Missing site diary record id");

  const recordSite = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: { siteId: true },
  });

  if (!recordSite?.siteId) {
    throw new Error("Site diary record is not assigned to a site");
  }

  const {
    accessToken,
    bisCaseId: bisCase,
    site,
  } = await requireBisAccessTokenForSite(recordSite.siteId);

  const diaryRecord = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: {
      id: true,
      Date: true,
      Works: true,
      Location: true,
      Comments: true,
      WorkersInvolved: true,
      Amounts: true,
      Units: true,
      archivedAt: true,
      evalMetadata: true,
      Site: { select: { organization: { select: { name: true } } } },
    },
  });

  if (!diaryRecord) {
    throw new Error("Site diary record not found");
  }
  const isProdev = isProdevOrganization(diaryRecord.Site?.organization?.name);
  if (isProdev) {
    if (readProdevMaterialDeliveryDraft(diaryRecord.evalMetadata)) {
      throw new Error("Materiālu piegādes melnraksts ir pieejams Noliktavā.");
    }
    if (
      readProdevBisWorkLink(diaryRecord.evalMetadata) ||
      readProdevBisMaterialReceiptLink(diaryRecord.evalMetadata)
    ) {
      throw new Error("Šis darbs jau ir piesaistīts BIS ierakstam.");
    }
    if (diaryRecord.archivedAt || readProdevBisReview(diaryRecord.evalMetadata)?.status !== "send_to_bis") {
      throw new Error("Pirms nosūtīšanas izvēlieties atzīmi “Sūtīt uz BIS”.");
    }
  }

  const references =
    options?.projectDocumentIds?.length || options?.estimatePositionId
      ? await validateBisDiaryReferences(recordSite.siteId, options)
      : { attributes: {}, relationships: {}, measurementId: undefined, measurementUnit: undefined };
  const baseUrl = getBisBaseUrl();
  const selectedResponsiblePersonId = options?.responsiblePersonId;
  const selectedResponsiblePersonType = options?.responsiblePersonType;
  const resolvedResponsiblePerson =
    selectedResponsiblePersonId != null && selectedResponsiblePersonType
      ? {
          responsiblePersonId: Number(selectedResponsiblePersonId),
          responsiblePersonType: String(selectedResponsiblePersonType),
        }
      : await resolveBisResponsiblePersonForCase(baseUrl, bisCase, accessToken);

  const eventDate = options?.eventDate
    ? new Date(options.eventDate).toISOString().slice(0, 10)
    : (diaryRecord.Date ?? new Date()).toISOString().slice(0, 10);
  const eventDateTo = options?.eventDateTo
    ? new Date(options.eventDateTo).toISOString().slice(0, 10)
    : null;
  if (eventDateTo && eventDateTo <= eventDate) {
    throw new Error("BIS event date to must be after the start date");
  }
  const multiDayWork = Boolean(eventDateTo);
  const eventTimeFrom = new Date().toTimeString().slice(0, 5);
  const submittedAmount = options?.amount !== undefined ? options.amount : diaryRecord.Amounts;
  const quantityPatch = references.measurementUnit
    ? reconcileDiaryQuantityUnit({
        Units: options?.quantityUnit ?? diaryRecord.Units,
        Amounts: submittedAmount,
      }, references.measurementUnit)
    : {};
  if (references.measurementId && !references.measurementUnit) {
    throw new Error("Neizdevās noteikt BIS tāmes mērvienību. Atjaunojiet BIS sarakstus.");
  }
  const amountValue = parseDefaultConstructionQuantity(
    Object.hasOwn(quantityPatch, "Amounts") ? quantityPatch.Amounts : submittedAmount,
  );
  if (amountValue === null || amountValue <= 0) {
    throw new Error("Pirms sūtīšanas uz BIS norādiet daudzumu izvēlētajā mērvienībā.");
  }
  const descriptionOverride = options?.worksDescription?.trim().slice(0, 200);
  const workDescription = isProdev
    ? getProdevBisWorkDescription(diaryRecord.Works).slice(0, 200)
    : (
        descriptionOverride ||
        diaryRecord.Comments ||
        ""
      )
        .trim()
        .replace(/^(?:Works|Comments)\s*:\s*/i, "");
  if (isProdev && !workDescription) {
    throw new Error("Pirms sūtīšanas uz BIS aizpildiet darba aprakstu kolonnā “Darbi”.");
  }

  const bisWeather = await getBisWeatherSummaryForSiteDay(
    recordSite.siteId,
    eventDate,
  );
  console.log("[BIS submit] weather summary result", {
    recordId,
    siteId: recordSite.siteId,
    eventDate,
    bisWeather,
  });

  const detailAttributes: Record<string, unknown> = {
    multi_day_work: multiDayWork,
    employees: Number(diaryRecord.WorkersInvolved ?? 1),
    quantity: amountValue,
    measurement: Number(
      references.measurementId ??
        options?.measurement ??
        process.env.BIS_DEFAULT_MEASUREMENT ??
        12,
    ),
  };

  if (bisWeather) {
    detailAttributes.weather_conditions = bisWeather.weatherConditionsLv;
    detailAttributes.weather_precipitation = bisWeather.hadPrecipitation;
    if (bisWeather.averageTemperatureC != null) {
      detailAttributes.weather_temperature = bisWeather.averageTemperatureC;
    }
  }

  const attachments: Array<{ type: "shared_attachments"; uuid: string }> = [];

  for (const selectedAttachment of options?.attachments ?? []) {
    const tempUuid = await uploadLogbookAttachmentToBis({
      photoUrl: selectedAttachment.url,
      accessToken,
      baseUrl,
      bisCase,
      attachmentPath: "performed_work_attachments",
    });

    if (tempUuid) {
      attachments.push({ type: "shared_attachments", uuid: tempUuid });
    }
  }

  const logbookUsedConstructionMaterials = (options?.materials ?? [])
    .filter((item) => item.constructionMaterialId)
    .map((item) => ({
      type: "construction_materials_join",
      attributes: {
        construction_material_id: item.constructionMaterialId,
        quantity: String(Number(item.quantity ?? 0)),
      },
    }));

  console.log("[BIS submit] prepared detail attributes", {
    recordId,
    detailAttributes,
  });

  const relationships: Record<string, unknown> = {
    ...references.relationships,
    detail: {
      data: {
        type: "performed_work",
        attributes: detailAttributes,
      },
    },
    logbook_used_construction_materials: {
      data: logbookUsedConstructionMaterials,
    },
  };

  if (attachments.length > 0) {
    relationships.attachments = {
      data: attachments,
    };
  }

  const payload = {
    data: {
      type: "performed_work",
      attributes: {
        ...references.attributes,
        event_date: eventDate,
        ...(eventDateTo ? { event_date_to: eventDateTo } : {}),
        event_time_from: eventTimeFrom,
        case_construction_round_id: site.bisConstructionRoundId,
        responsible_person_id: resolvedResponsiblePerson.responsiblePersonId,
        responsible_person_type:
          resolvedResponsiblePerson.responsiblePersonType,
        description:
          workDescription || "Site diary entry sent from worksRecorded",
      },
      relationships,
    },
  };

  const performedWorksUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/performed_works`;
  logBisJsonRequest(
    "create performed_work",
    "POST",
    performedWorksUrl,
    payload,
  );
  const res = await bisFetch(baseUrl, performedWorksUrl, {
    method: "POST",
    headers: {
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    console.error("[BIS submit] BIS create performed_work failed", {
      recordId,
      request: {
        url: performedWorksUrl,
        payload,
      },
      status: res.status,
      statusText: res.statusText,
      detailAttributes,
      response: json,
    });
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to send site diary to BIS",
    );
  }

  const bisId = json?.data?.id ? String(json.data.id) : null;

  if (bisId) {
    const bisStatus =
      json?.data?.attributes?.status == null
        ? "sent"
        : String(json.data.attributes.status);
    await prisma.sitediaryrecords.update({
      where: { id: recordId },
      data: { BISId: bisId, bisStatus },
    });
  }

  return {
    success: true,
    bisId,
    response: json,
  };
}

export async function getBisCharacterMeasures(siteId: string) {
  if (!siteId) throw new Error("Missing site id");
  const user = await requireUser();
  await orgCheck(user.id, siteId);

  const { accessToken } = await requireBisAccessTokenForSite(siteId);
  const baseUrl = getBisBaseUrl();

  const classifierRows = await fetchBisPagedList(
    `${baseUrl}/bisp/api/portal/classifiers?filter[typ_eq]=character_measures`,
    accessToken,
  );

  const allowedMeasurementNames = new Set([
    "cm",
    "dienas",
    "gab",
    "ha",
    "kg",
    "km",
    "komplekts",
    "kv",
    "kva",
    "kw",
    "l",
    "m",
    "m2",
    "m3",
    "mēneši",
    "mm",
    "mm2",
    "stundas",
    "t",
  ]);

  return classifierRows
    .map((item: any) => ({
      id: item?.attributes?.code == null ? "" : String(item.attributes.code),
      name: item?.attributes?.name == null ? "" : String(item.attributes.name),
    }))
    .filter((item: { id: string; name: string }) => {
      if (!item.id || !item.name) return false;
      const normalizedName = item.name
        .trim()
        .replace(/[.\s]/g, "")
        .toLowerCase();
      return allowedMeasurementNames.has(normalizedName);
    })
    .sort((a: { name: string }, b: { name: string }) =>
      a.name.localeCompare(b.name),
    );
}

type BisApproverSelection = {
  memberId: string;
  memberType: string | null;
  level: number | null;
};

export async function getPossibleSiteDiaryBisApprovers(recordId: string) {
  if (!recordId) throw new Error("Missing site diary record id");

  const user = await requireUser();
  const record = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: { siteId: true, BISId: true },
  });

  if (!record?.siteId) {
    throw new Error("Site diary record is not assigned to a site");
  }

  await orgCheck(user.id, record.siteId);

  if (!record.BISId) {
    throw new Error("Send this record to BIS before selecting approvers");
  }

  const { accessToken, bisCaseId } = await requireBisAccessTokenForSite(
    record.siteId,
  );
  const baseUrl = getBisBaseUrl();
  const approversUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCaseId}/logbook/performed_works/${record.BISId}/possible_approvers`;
  logBisGetRequest("fetch possible approvers", approversUrl);

  const res = await bisFetch(baseUrl, approversUrl, {
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to fetch BIS possible approvers",
    );
  }

  return (Array.isArray(json?.data) ? json.data : []).map((item: any) => ({
    memberId: String(item?.attributes?.member_id ?? item?.id ?? ""),
    memberType: item?.attributes?.member_type ?? null,
    level:
      item?.attributes?.level == null ? null : Number(item.attributes.level),
    name:
      item?.attributes?.member_name ??
      item?.attributes?.name ??
      item?.attributes?.full_name ??
      item?.attributes?.approver_name ??
      null,
    status: item?.attributes?.status ?? null,
  }));
}

export async function getSiteDiaryBisApprovalStatus(recordId: string) {
  if (!recordId) throw new Error("Missing site diary record id");

  const user = await requireUser();
  const record = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: { siteId: true, BISId: true },
  });

  if (!record?.siteId || !record.BISId) {
    return null;
  }

  await orgCheck(user.id, record.siteId);

  const { accessToken, bisCaseId } = await requireBisAccessTokenForSite(
    record.siteId,
  );
  const baseUrl = getBisBaseUrl();
  const approvalStatusUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCaseId}/logbook/performed_works/${record.BISId}`;
  logBisGetRequest("fetch performed_work status", approvalStatusUrl);

  const res = await bisFetch(baseUrl, approvalStatusUrl, {
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    if (res.status === 404) {
      await prisma.sitediaryrecords.update({
        where: { id: recordId },
        data: { BISId: null, bisStatus: null },
      });
      return null;
    }
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to fetch BIS record status",
    );
  }

  const status = json?.data?.attributes?.status
    ? String(json.data.attributes.status)
    : null;
  await prisma.sitediaryrecords.update({
    where: { id: recordId },
    data: { bisStatus: status },
  });

  return status;
}

export async function submitSiteDiaryRecordToBisApproval(
  recordId: string,
  approvers: BisApproverSelection[],
) {
  if (!recordId) throw new Error("Missing site diary record id");
  if (!approvers.length) throw new Error("Select at least one approver");

  const user = await requireUser();
  const record = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: { siteId: true, BISId: true },
  });

  if (!record?.siteId) {
    throw new Error("Site diary record is not assigned to a site");
  }

  await orgCheck(user.id, record.siteId);

  if (!record.BISId) {
    throw new Error("Send this record to BIS before approval");
  }

  const { accessToken, bisCaseId } = await requireBisAccessTokenForSite(
    record.siteId,
  );
  const baseUrl = getBisBaseUrl();

  const submitToApproveUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCaseId}/logbook/performed_works/${record.BISId}/submit_to_approve`;
  const submitToApprovePayload = {
    data: {
      type: "performed_work",
      relationships: {
        approvers: {
          data: approvers.map((approver) => ({
            type: "approver",
            attributes: {
              member_id: Number(approver.memberId),
              member_type: approver.memberType,
              level: approver.level,
            },
          })),
        },
      },
    },
  };
  logBisJsonRequest(
    "submit performed_work to approve",
    "PATCH",
    submitToApproveUrl,
    submitToApprovePayload,
  );
  const res = await bisFetch(baseUrl, submitToApproveUrl, {
    method: "PATCH",
    headers: {
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(submitToApprovePayload),
    cache: "no-store",
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    console.error("[BIS submit] submit_to_approve failed", {
      recordId,
      request: {
        url: submitToApproveUrl,
        payload: submitToApprovePayload,
      },
      status: res.status,
      statusText: res.statusText,
      response: json,
    });
    throw new Error(
      json?.errors?.[0]?.detail ||
        json?.error ||
        "Failed to submit site diary record for BIS approval",
    );
  }

  const status = json?.data?.attributes?.status
    ? String(json.data.attributes.status)
    : "submitted_to_approve";
  await prisma.sitediaryrecords.update({
    where: { id: recordId },
    data: { bisStatus: status },
  });

  return {
    status,
  };
}

export async function copySiteDiaryRecordToDate(
  recordId: string,
  targetDateISO: string,
  siteId?: string | null,
  options: SiteDiaryFlowHint = {},
) {
  if (!recordId) throw new Error("Missing site diary record id");
  if (!targetDateISO) throw new Error("Missing target date");

  const user = await requireUser();
  const sourceQuery = {
    where: { id: recordId },
    select: {
      userId: true,
      workerId: true,
      siteId: true,
      organizationId: true,
      Date_Custom_1: true,
      Date_Custom_2: true,
      Location: true,
      Location_Custom_1: true,
      Location_Custom_2: true,
      Works: true,
      Works_Custom_1: true,
      Works_Custom_2: true,
      Comments: true,
      Comments_Custom_1: true,
      Comments_Custom_2: true,
      originalUserComment: true,
      originalAudioUrl: true,
      Units: true,
      Amounts: true,
      WorkersInvolved: true,
      TimeInvolved: true,
      Photos: true,
    },
  };
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId, options);
  const source = useZtcRecords
    ? await prisma.ztcRecords.findUnique(sourceQuery)
    : await prisma.sitediaryrecords.findUnique(sourceQuery);

  if (!source?.siteId) {
    throw new Error("Source site diary record not found");
  }

  const sourceSite = await orgCheck(user.id, source.siteId);
  if (!sourceSite || !sourceSite.organizationId || source.organizationId !== sourceSite.organizationId) {
    throw new Error("Source site diary record not found");
  }

  const targetDate = new Date(targetDateISO);
  if (Number.isNaN(targetDate.getTime())) {
    throw new Error("Invalid target date");
  }

  const copyData = {
    userId: source.userId,
    workerId: source.workerId,
    siteId: source.siteId,
    organizationId: source.organizationId,
    Date: targetDate,
    Date_Custom_1: source.Date_Custom_1,
    Date_Custom_2: source.Date_Custom_2,
    Location: source.Location,
    Location_Custom_1: source.Location_Custom_1,
    Location_Custom_2: source.Location_Custom_2,
    Works: source.Works,
    Works_Custom_1: source.Works_Custom_1,
    Works_Custom_2: source.Works_Custom_2,
    Comments: source.Comments,
    Comments_Custom_1: source.Comments_Custom_1,
    Comments_Custom_2: source.Comments_Custom_2,
    originalUserComment: source.originalUserComment,
    originalAudioUrl: source.originalAudioUrl,
    Units: source.Units,
    Amounts: source.Amounts,
    WorkersInvolved: source.WorkersInvolved,
    TimeInvolved: source.TimeInvolved,
    Photos: source.Photos,
    BISId: null,
    bisStatus: null,
  };
  const copied = useZtcRecords
    ? await auditZtcMutation("copySiteDiaryRecord", (tx) => tx.ztcRecords.create({ data: copyData, select: { id: true } }),
        { source: "manual", actorId: user.id, details: { copiedFromRecordId: recordId } })
    : await prisma.$transaction(async (tx) => {
        await ensureDiaryPhotoAttachmentsById(tx, recordId, source.siteId!, sourceSite.organizationId!);
        const created = await tx.sitediaryrecords.create({ data: copyData, select: { id: true } });
        await ensureDiaryPhotoAttachmentsById(tx, created.id, source.siteId!, sourceSite.organizationId!);
        return created;
      });

  return { id: copied.id };
}

export async function getSiteDiaryProjectCopyTargets(
  sourceSiteId: string,
  options: SiteDiaryFlowHint = {},
): Promise<SiteDiaryCopyTarget[]> {
  if (!sourceSiteId) throw new Error("Missing source site id");

  const user = await requireUser();
  const sourceSite = await orgCheck(user.id, sourceSiteId);
  if (!sourceSite || !sourceSite.organizationId) {
    throw new Error("Source project not found");
  }
  await assertNormalSiteDiaryCopyForSite(sourceSiteId, options);

  return prisma.site.findMany({
    where: {
      organizationId: sourceSite.organizationId,
      id: { not: sourceSiteId },
    },
    orderBy: [{ name: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      description: true,
      subdirectory: true,
    },
  });
}

type CopySiteDiaryRecordsToProjectArgs = SiteDiaryFlowHint & {
  sourceSiteId: string;
  targetSiteId: string;
  recordIds: string[];
};

export async function copySiteDiaryRecordsToProject({
  sourceSiteId,
  targetSiteId,
  recordIds,
  ...options
}: CopySiteDiaryRecordsToProjectArgs) {
  if (!sourceSiteId) throw new Error("Missing source site id");
  if (!targetSiteId) throw new Error("Missing target site id");
  if (sourceSiteId === targetSiteId)
    throw new Error("Choose a different target project");
  assertNormalSiteDiaryCopy(options);

  const uniqueRecordIds = Array.from(new Set(recordIds.filter(Boolean)));
  if (uniqueRecordIds.length === 0) throw new Error("No records selected");

  const user = await requireUser();
  const [sourceSite, targetSite] = await Promise.all([
    orgCheck(user.id, sourceSiteId),
    orgCheck(user.id, targetSiteId),
  ]);

  if (!sourceSite || !sourceSite.organizationId) {
    throw new Error("Source project not found");
  }
  if (!targetSite || !targetSite.organizationId) {
    throw new Error("Target project not found");
  }
  if (sourceSite.organizationId !== targetSite.organizationId) {
    throw new Error("Target project must belong to the same organization");
  }
  await Promise.all([
    assertNormalSiteDiaryCopyForSite(sourceSiteId, options),
    assertNormalSiteDiaryCopyForSite(targetSiteId, options),
  ]);

  return prisma.$transaction(async (tx) => {
    const sourceRecords = await tx.sitediaryrecords.findMany({
      where: {
        id: { in: uniqueRecordIds },
        siteId: sourceSiteId,
        archivedAt: null,
      },
      select: {
        id: true,
        userId: true,
        workerId: true,
        organizationId: true,
        Date: true,
        Date_Custom_1: true,
        Date_Custom_2: true,
        Location: true,
        Location_Custom_1: true,
        Location_Custom_2: true,
        Works: true,
        Works_Custom_1: true,
        Works_Custom_2: true,
        Comments: true,
        Comments_Custom_1: true,
        Comments_Custom_2: true,
        originalUserComment: true,
        originalAudioUrl: true,
        Units: true,
        Amounts: true,
        WorkersInvolved: true,
        TimeInvolved: true,
        Photos: true,
      },
    });

    if (sourceRecords.length !== uniqueRecordIds.length) {
      throw new Error(
        "Some selected records were not found in the source project",
      );
    }

    const copiedRecords = await Promise.all(
      uniqueRecordIds.map(async (recordId) => {
        const source = sourceRecords.find((record) => record.id === recordId);
        if (!source) {
          throw new Error(
            "Some selected records were not found in the source project",
          );
        }

        await ensureDiaryPhotoAttachments(tx, { ...source, siteId: sourceSiteId });
        const created = await tx.sitediaryrecords.create({
          data: {
            userId: source.userId,
            workerId: source.workerId,
            siteId: targetSiteId,
            organizationId: targetSite.organizationId,
            Date: source.Date,
            Date_Custom_1: source.Date_Custom_1,
            Date_Custom_2: source.Date_Custom_2,
            Location: source.Location,
            Location_Custom_1: source.Location_Custom_1,
            Location_Custom_2: source.Location_Custom_2,
            Works: source.Works,
            Works_Custom_1: source.Works_Custom_1,
            Works_Custom_2: source.Works_Custom_2,
            Comments: source.Comments,
            Comments_Custom_1: source.Comments_Custom_1,
            Comments_Custom_2: source.Comments_Custom_2,
            originalUserComment: source.originalUserComment,
            originalAudioUrl: source.originalAudioUrl,
            Units: source.Units,
            Amounts: source.Amounts,
            WorkersInvolved: source.WorkersInvolved,
            TimeInvolved: source.TimeInvolved,
            Photos: source.Photos,
            BISId: null,
            bisStatus: null,
            saveBatchId: null,
            archivedAt: null,
            archiveReason: null,
            archivedByMessageId: null,
          },
          select: { id: true },
        });
        await ensureDiaryPhotoAttachments(tx, { ...source, id: created.id, siteId: targetSiteId, organizationId: targetSite.organizationId });
        return created;
      }),
    );

    return {
      count: copiedRecords.length,
      recordIds: copiedRecords.map((record) => record.id),
      targetSiteId,
    };
  });
}

const bisDiarySyncCache = new BisDiarySyncCache();

export async function syncDeletedSiteDiaryBisRecords(siteId: string, force = false) {
  if (!siteId) throw new Error("Missing site id");
  const user = await requireUser();
  const site = await orgCheck(user.id, siteId);
  if (!site) throw new Error("Nav piekļuves projektam.");
  const baseUrl = getBisBaseUrl();
  return bisDiarySyncCache.run(`${baseUrl}:${user.id}:${siteId}`, async () => {
    const { accessToken, bisCaseId } = await requireBisAccessTokenForSite(siteId);
    const records = await prisma.sitediaryrecords.findMany({
      where: { siteId, archivedAt: null, BISId: { not: null } },
      select: { id: true, BISId: true, bisStatus: true },
    });
    return syncLinkedBisRecords({
      records,
      fetchRecord: (bisId) => {
        const url = `${baseUrl}/bisp/api/portal/bis_cases/${bisCaseId}/logbook/performed_works/${bisId}`;
        logBisGetRequest("sync performed_work existence", url);
        return bisFetch(baseUrl, url, {
          headers: { Accept: "application/vnd.api+json", Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
          signal: AbortSignal.timeout(15_000),
        });
      },
      updateRecord: (record, data) => prisma.sitediaryrecords.updateMany({
        where: { id: record.id, siteId, BISId: record.BISId, archivedAt: null },
        data,
      }),
    });
  }, force);
}

export async function getSiteDiaryRecordBisUrl(recordId: string) {
  if (!recordId) throw new Error("Missing site diary record id");

  const user = await requireUser();
  const record = await prisma.sitediaryrecords.findUnique({
    where: { id: recordId },
    select: { siteId: true, BISId: true },
  });

  if (!record?.siteId || !record.BISId) return null;
  await orgCheck(user.id, record.siteId);

  const baseUrl = getBisBaseUrl();
  return `${baseUrl}/bisp/lv/portal/logbooks/performed_works/${record.BISId}/edit`;
}

async function uploadLogbookAttachmentToBis({
  photoUrl,
  accessToken,
  baseUrl,
  bisCase,
  attachmentPath,
}: {
  photoUrl: string;
  accessToken: string;
  baseUrl: string;
  bisCase: string;
  attachmentPath: string;
}): Promise<string | null> {
  if (!photoUrl) return null;

  const fileResponse = await fetch(photoUrl, { cache: "no-store" });
  if (!fileResponse.ok) {
    console.warn(
      `Skipping BIS upload. Unable to download attachment: ${photoUrl}`,
    );
    return null;
  }

  const arrayBuffer = await fileResponse.arrayBuffer();
  const blob = new Blob([arrayBuffer], {
    type: fileResponse.headers.get("content-type") || "image/jpeg",
  });

  const form = new FormData();
  form.append("upload[file]", blob, "attachment.jpg");
  form.append("upload[obj_id]", crypto.randomUUID());

  const uploadUrl = `${baseUrl}/bisp/api/portal/bis_cases/${bisCase}/logbook/${attachmentPath}`;
  logBisRequest("upload logbook attachment", "POST", uploadUrl, {
    formDataKeys: ["upload[file]", "upload[obj_id]"],
    fileName: "attachment.jpg",
    objId: form.get("upload[obj_id]"),
    attachmentPath,
  });
  const uploadResponse = await bisFetch(baseUrl, uploadUrl, {
    method: "POST",
    headers: {
      Accept: "application/vnd.api+json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
    cache: "no-store",
  });

  if (!uploadResponse.ok) {
    const errText = await uploadResponse.text();
    console.warn(`Skipping BIS attachment. Upload failed: ${errText}`);
    return null;
  }

  const json = await uploadResponse.json();
  return json?.data?.attributes?.temp_uuid ?? null;
}

export async function getFilledDays({
  siteId,
  year,
  month,
  flowId,
}: Args & SiteDiaryFlowHint): Promise<number[]> {
  const trace = createPerfTrace({
    route: "action.siteDiary.getFilledDays",
    category: "action",
    siteId,
  });
  const from = new Date(year, month, 1);
  const to = new Date(year, month + 1, 1);
  const useZtcRecords = await shouldUseZtcRecordsForSite(siteId, { flowId });
  const recordsPromise = useZtcRecords
    ? prisma.ztcRecords.findMany({
        where: {
          siteId,
          Date_Custom_2: { not: null },
          NOT: [{ Date: null }, { Works: null }, { Works: "" }],
          AND: [buildZtcNotCancelledWhere()],
          OR: [
            { Date: { gte: from, lt: to } },
            { Date_Custom_1: { gte: from, lt: to } },
          ],
        },
        select: { Date: true, Date_Custom_1: true },
      })
    : prisma.sitediaryrecords.findMany({
        where: {
          siteId,
          archivedAt: null,
          Date: { gte: from, lt: to },
        },
        select: { Date: true, Date_Custom_1: true },
      });

  try {
    const [records, photos] = await trace.measure("monthQueries", () =>
      Promise.all([
        recordsPromise,

        // photos in month (with a valid URL)
        photoStoreForFlow(useZtcRecords).findMany({
          where: {
            siteId,
            Date: { gte: from, lt: to },
            OR: [{ URL: { not: null } }, { fileUrl: { not: null } }],
          },
          select: { Date: true },
        }),
      ]),
    );

    // Collect unique day numbers
    const daysSet = new Set<number>();

    records.forEach((rec) => {
      if (rec.Date) daysSet.add(new Date(rec.Date).getDate());
      if (rec.Date_Custom_1) daysSet.add(new Date(rec.Date_Custom_1).getDate());
    });

    photos.forEach((p) => {
      if (p.Date) daysSet.add(new Date(p.Date).getDate());
    });

    const days = Array.from(daysSet).sort((a, b) => a - b);

    trace.end({
      status: 200,
      extra: {
        year,
        month: month + 1,
        recordCount: records.length,
        photoCount: photos.length,
        dayCount: days.length,
      },
    });

    return days;
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: {
        year,
        month: month + 1,
      },
    });
    throw error;
  }
}

export async function getSiteDiarySchema({ siteId }) {
  if (!siteId) return null;
  const settings = await prisma.sitediarysettings.findUnique({
    where: { siteId },
    select: { schema: true },
  });
  return settings?.schema ? JSON.parse(settings.schema) : null;
}

export async function deleteSchemaBySiteId(formData: FormData) {
  const siteId = formData.get("siteId") as string;
  if (!siteId) throw new Error("siteId is required");

  await prisma.sitediarysettings.delete({
    where: { siteId },
  });

  return { success: true, siteId };
}

export async function getLocationsWorksFromSiteSchema(
  siteId: string,
  type: "Location" | "Work",
) {
  const schema = await getSiteDiarySchema({ siteId });

  function extractLocationNames(schema) {
    return schema
      .filter((node) => node.type === "Location")
      .map((node) => node.name);
  }
  function extractWorkNames(schema) {
    const worksSet = new Set();
    function walk(node) {
      if (node.type === "Work") worksSet.add(node.name);
      node.children?.forEach(walk);
    }
    schema.forEach(walk);
    return Array.from(worksSet);
  }

  if (type === "Location") {
    return extractLocationNames(schema);
  } else {
    return extractWorkNames(schema);
  }
}

export async function savePhoto({
  userId,
  workerId,
  siteId,
  url,
  fileUrl,
  mediaPurpose,
  comment,
  location,
  date,
}: SavePhotoArgs) {
  console.log("=== savePhoto() CALLED ===");

  console.log("Incoming args:", {
    userId,
    workerId,
    siteId,
    url,
    fileUrl,
    mediaPurpose,
    comment,
    location,
    date,
  });

  // Determine entity identity & mode
  const entityId = workerId ?? userId;
  const isWorker = !!workerId;

  console.log("Entity identification:", {
    entityId,
    isWorkerMode: isWorker ? "WORKER" : "USER",
  });

  // Fetch organization
  let org: string | null = null;
  if (entityId) {
    try {
      org = isWorker
        ? await getOrganizationIdByWorkerId(entityId)
        : await getOrganizationIdByUserId(entityId);

      console.log("Resolved organizationId:", org);
    } catch (err) {
      console.error("Error resolving organization ID:", err);
    }
  } else {
    console.warn("No entityId provided → organizationId will be NULL");
  }

  // Prepare data for Prisma
  const data = {
    Date: date ?? new Date(),
    URL: url ?? null,
    fileUrl: fileUrl ?? url ?? null,
    mediaPurpose: mediaPurpose ?? PHOTO_MEDIA_PURPOSE_SITE_DIARY,
    Comment: comment ?? null,
    Location: location ?? null,
    userId: userId ?? null,
    workerId: workerId ?? null,
    siteId: siteId ?? null,
    organizationId: org,
  };

  console.log("Prisma create payload:", data);

  try {
    const photoStore = await getSitePhotoStore({ siteId, organizationId: org });
    const rec = await photoStore.create({ data });

    console.log("Photo saved successfully:", rec);
    return rec;
  } catch (err) {
    console.error("❌ Error saving photo:", err);
    throw err;
  }
}

export async function getPhotosByDate({
  siteId,
  startISO,
  endISO,
}: GetPhotosByDateArgs) {
  const trace = createPerfTrace({
    route: "action.siteDiary.getPhotosByDate",
    category: "action",
    siteId,
  });
  const start = new Date(startISO);
  const end = new Date(endISO);

  try {
    if (!siteId || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end) {
      throw new Error("Invalid gallery date or project");
    }
    const user = await requireUser();
    const site = await orgCheck(user.id, siteId);
    if (!site || !site.organizationId) throw new Error("Project access denied");
    const photoWhere = await diaryDayPhotoWhere({ siteId, organizationId: site.organizationId, start, end });
    const { photoStore, flowModuleKey } = await getSitePhotoContext({ siteId, organizationId: site.organizationId });
    const showAuthor = flowModuleKey === FLOW_MODULE_KEYS.SBSTOMME_CONSTRUCTION;
    const useZtcRecords = photoStore === (prisma.ztcPhoto as unknown);
    const photoQuery = { where: photoWhere, orderBy: { Date: "desc" as const } };
    const photoSelect = {
      id: true,
      Date: true,
      URL: true,
      fileUrl: true,
      Comment: true,
      Location: true,
      siteId: true,
      userId: true,
    } as const;
    const readDayPhotos = async () => {
      if (!showAuthor) return photoStore.findMany({ ...photoQuery, select: photoSelect });
      const records = await photoStore.findMany({
        ...photoQuery,
        select: { ...photoSelect, ...sbStommePhotoAuthorSelect },
      });
      return records.map((photo) => withSbStommePhotoAuthor(photo, site));
    };
    const audioWhere = {
      siteId,
      organizationId: site.organizationId,
      Date: { gte: start, lt: end },
      AND: [{ originalAudioUrl: { not: null } }, { originalAudioUrl: { not: "" } }],
    };
    const audioSelect = {
      id: true, Date: true, Location: true, Works: true,
      originalUserComment: true, originalAudioUrl: true,
      siteId: true, userId: true, workerId: true,
    } as const;
    const [photos, audioRecords] = await trace.measure("dateQueries", () =>
      Promise.all([
        readDayPhotos(),
        useZtcRecords
          ? prisma.ztcRecords.findMany({ where: audioWhere, orderBy: { Date: "desc" }, select: audioSelect })
          : prisma.sitediaryrecords.findMany({ where: { ...audioWhere, archivedAt: null }, orderBy: { Date: "desc" }, select: audioSelect }),
      ]),
    );

    trace.end({
      status: 200,
      extra: {
        startISO,
        endISO,
        photoCount: photos.length,
        audioRecordCount: audioRecords.length,
      },
    });

    return { photos, audioRecords };
  } catch (error) {
    trace.fail(error, {
      status: 500,
      extra: { startISO, endISO },
    });
    throw error;
  }
}

export async function deletePhotoById(id: string, requestedSiteId?: string) {
  const { siteId, deletedUrls, deletedRecordIds } = await deleteDiaryPhoto(id, requestedSiteId);
  revalidatePath(`/dashboard/sites/${siteId}`, "layout");
  revalidatePath("/dashboard/all-projects");
  return { ok: true, siteId, deletedUrls, deletedRecordIds };
}

function parsePhotoMoveTargetDate(value: string) {
  const trimmed = value.trim();
  const localDateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (localDateMatch) {
    const [, year, month, day] = localDateMatch;
    return new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0, 0);
  }

  return new Date(trimmed);
}

export async function movePhotoToDate({
  photoId,
  targetDate,
  siteId,
}: {
  photoId: string;
  targetDate: string;
  siteId?: string;
}) {
  const normalizedPhotoId = photoId.trim();
  if (!normalizedPhotoId) throw new Error("Missing photoId");

  const parsedDate = parsePhotoMoveTargetDate(targetDate);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error("Invalid target date");
  }

  const user = await requireUser();
  const photoStore = await getUserPhotoStore(user.id, siteId);
  const photo = await photoStore.findUnique({
    where: { id: normalizedPhotoId },
    select: {
      id: true,
      siteId: true,
      mediaPurpose: true,
    },
  });

  if (!photo?.siteId) {
    throw new Error("Photo not found");
  }

  const site = await orgCheck(user.id, photo.siteId);
  if (!site) {
    throw new Error("Photo not found");
  }

  if (photo.mediaPurpose === PHOTO_MEDIA_PURPOSE_WAREHOUSE_INVOICE) {
    throw new Error(
      "Warehouse invoice photos cannot be moved in the site diary.",
    );
  }

  const updated = await photoStore.update({
    where: { id: normalizedPhotoId },
    data: { Date: parsedDate },
    select: {
      id: true,
      Date: true,
      siteId: true,
    },
  });

  return { ok: true, photo: updated };
}

export async function movePhotosToDate({
  photoIds,
  targetDate,
  siteId,
}: {
  photoIds: string[];
  targetDate: string;
  siteId?: string;
}) {
  const normalizedPhotoIds = Array.from(
    new Set(photoIds.map((id) => id.trim()).filter(Boolean)),
  );
  if (normalizedPhotoIds.length === 0) throw new Error("Missing photoIds");

  const parsedDate = parsePhotoMoveTargetDate(targetDate);
  if (Number.isNaN(parsedDate.getTime())) {
    throw new Error("Invalid target date");
  }

  const user = await requireUser();
  const photoStore = await getUserPhotoStore(user.id, siteId);
  const photos = await photoStore.findMany({
    where: {
      id: { in: normalizedPhotoIds },
    },
    select: {
      id: true,
      siteId: true,
      mediaPurpose: true,
    },
  });

  if (
    photos.length !== normalizedPhotoIds.length ||
    photos.some((photo) => !photo.siteId)
  ) {
    throw new Error("Some photos were not found");
  }

  const siteIds = Array.from(
    new Set(
      photos
        .map((photo) => photo.siteId)
        .filter((siteId): siteId is string => Boolean(siteId)),
    ),
  );
  for (const siteId of siteIds) {
    const site = await orgCheck(user.id, siteId);
    if (!site) throw new Error("Some photos were not found");
  }

  if (
    photos.some(
      (photo) => photo.mediaPurpose === PHOTO_MEDIA_PURPOSE_WAREHOUSE_INVOICE,
    )
  ) {
    throw new Error(
      "Warehouse invoice photos cannot be moved in the site diary.",
    );
  }

  const updated = await photoStore.updateMany({
    where: {
      id: { in: normalizedPhotoIds },
    },
    data: {
      Date: parsedDate,
    },
  });

  return {
    ok: true,
    movedCount: updated.count,
    photoIds: normalizedPhotoIds,
    Date: parsedDate,
  };
}

const PHOTOS_PER_PAGE = 30;
/**
 * Fetches a paginated list of photos for a given site ID, optionally filtered by date range.
 * @param siteId The ID of the site (project).
 * @param page The current page number (1-based index).
 * @param startDate Optional starting date for the filter (inclusive).
 * @param endDate Optional ending date for the filter (inclusive).
 * @returns A promise that resolves to an object containing photos and the total count.
 */
export async function getAllPhotos(
  siteId: string,
  page: number,
  startDate?: Date,
  endDate?: Date,
) {
  try {
    const user = await requireUser();
    const site = await orgCheck(user.id, siteId);
    if (!site) throw new Error("Project access denied");
    const photoStore = await getSitePhotoStore({ siteId, organizationId: site.organizationId });
    const skip = (page - 1) * PHOTOS_PER_PAGE;

    // Build the WHERE clause
    let dateFilter = {};
    if (startDate && endDate) {
      // Ensure both ends of the range are used for filtering
      dateFilter = {
        Date: {
          gte: startDate,
          lte: endDate,
        },
      };
    }

    const whereClause = {
      siteId: siteId,
      ...dateFilter,
      AND: [{ fileUrl: { not: null } }, { fileUrl: { not: "" } }],
    };

    // 1. Fetch the photos for the current page
    const photos = await photoStore.findMany({
      where: whereClause,
      orderBy: {
        Date: "desc",
      },
      skip: skip,
      take: PHOTOS_PER_PAGE,
      select: {
        id: true,
        fileUrl: true,
        Date: true,
        Comment: true,
        Location: true,
      },
    });

    // 2. Get the total count of all photos for pagination logic
    const totalCount = await photoStore.count({
      where: whereClause,
    });

    return {
      photos,
      totalCount: totalCount,
    };
  } catch (error) {
    console.error(`Failed to fetch photos for siteId ${siteId}:`, error);
    throw new Error("Could not retrieve paginated project photos.");
  }
}
