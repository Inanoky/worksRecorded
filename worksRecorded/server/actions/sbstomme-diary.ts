"use server";

import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { buildDefaultConstructionDiaryConfig } from "@/flows/default-construction/lib/diary-config";
import { normalizeDiaryPhotoUrls } from "@/flows/default-construction/lib/diary-photos";
import {
  DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY,
  normalizeDefaultConstructionForma2State,
} from "@/flows/default-construction/lib/forma2-analytics";
import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import {
  getDefaultConstructionForma2WorkSyncManifest,
  normalizeForma2WorkOptionKey,
} from "@/flows/default-construction/lib/forma2-work-options-manifest";
import {
  getDefaultConstructionDiaryLocations,
  getDefaultConstructionProductivitySettings,
} from "@/flows/default-construction/lib/site-diary-productivity-settings";
import { plannerToday } from "@/flows/default-construction/planner/model";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import { readSbStommeDiary } from "@/flows/sbstomme-construction/diary-data";
import { appendDiaryEdit } from "@/flows/sbstomme-construction/diary-edit-history";
import { readSbStommeRecordHistory } from "@/flows/sbstomme-construction/diary-history";
import {
  readSbStommeDiaryPhotoReceipts,
  readSbStommeDiaryPhotoUploads,
} from "@/flows/sbstomme-construction/diary-photo-upload";
import {
  sbStommeDiaryPhotoLimit,
  sbStommeDiaryPhotoReceipts,
  sbStommeDiaryPhotoUploadInput,
} from "@/flows/sbstomme-construction/diary-photo-upload-input";
import {
  type DiaryPosition,
  diaryContentVersion,
  diaryEntryRevision,
  diaryMetadata,
  diaryRecordScope,
  diaryReviewFields,
  diaryWorkTimeRange,
  isDiaryApprovalCurrent,
  isSubmittedDiaryWork,
} from "@/flows/sbstomme-construction/diary-record";
import { canChangeEntry } from "@/flows/sbstomme-construction/permissions";
import { quantityFromPlanPercentage } from "@/flows/sbstomme-construction/work-form";
import { deleteWorkFormPhotos } from "@/flows/sbstomme-construction/work-form-photos";
import { workerReportMetadata } from "@/flows/sbstomme-construction/work-form-report";
import {
  fitsWorkQuantityBudget,
  readWorkQuantityReports,
  workQuantityUsage,
} from "@/flows/sbstomme-construction/work-quantity-budget";
import { organizationWorkerWhere } from "@/lib/flows/worker-organization-scope";
import { createPerfTrace } from "@/lib/observability/perf";
import {
  PHOTO_MEDIA_PURPOSE_SITE_DIARY,
  siteDiaryPhotoPurposeWhere,
} from "@/lib/photos/media-purpose";
import {
  fetchSiteWeatherDay,
  type SiteDayWeatherHour,
  siteWeatherMapLocation,
} from "@/lib/site-diary/site-day-weather";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

type DiaryReadContext = {
  tx: Prisma.TransactionClient;
  site: Parameters<typeof readSbStommeDiary>[1];
  canManageTeam: boolean;
  trace: ReturnType<typeof createPerfTrace>;
};

async function loadDiarySnapshot({
  tx,
  site,
  canManageTeam,
  trace,
}: DiaryReadContext) {
  return {
    snapshot: await trace.measure("snapshot", () =>
      readSbStommeDiary(tx, site),
    ),
    canManageTeam,
  };
}

async function readAuthorizedDiary<
  T extends Awaited<ReturnType<typeof loadDiarySnapshot>> | null,
>(
  siteId: string,
  route: "getSbStommeDiary" | "pollSbStommeDiary",
  read: (context: DiaryReadContext) => Promise<T>,
) {
  const trace = createPerfTrace({
    route,
    category: "action",
    siteId,
  });
  try {
    const { id } = await trace.measure("auth", () => requireUser());
    const diary = await prisma.$transaction(
      async (tx) => {
        const access = await requireSbStommeDiaryAccess(tx, siteId, id, trace);
        return read({ tx, ...access, trace });
      },
      { isolationLevel: "RepeatableRead" },
    );
    trace.end({
      status: 200,
      extra: diary
        ? { entries: diary.snapshot.entries.length }
        : { unchanged: true },
    });
    return diary;
  } catch (error) {
    trace.fail(error, { status: 500 });
    throw error;
  }
}

export async function getSbStommeDiary(siteId: string) {
  return readAuthorizedDiary(siteId, "getSbStommeDiary", loadDiarySnapshot);
}

export async function getSbStommeDiaryHistory(siteId: string, entryId: string) {
  const trace = createPerfTrace({ route: "getSbStommeDiaryHistory", category: "action", siteId });
  try {
    const { id } = await trace.measure("auth", () => requireUser());
    const history = await prisma.$transaction(async (tx) => {
      const { site } = await requireSbStommeDiaryAccess(tx, siteId, id, trace);
      return trace.measure("recordHistory", () =>
        readSbStommeRecordHistory(tx, siteId, site.organizationId, entryId),
      );
    }, { isolationLevel: "RepeatableRead" });
    trace.end({ status: 200 });
    return history;
  } catch (error) {
    trace.fail(error, { status: 500 });
    throw error;
  }
}

const diaryPollState = z.object({
  entryCount: z.number().int().nonnegative(),
  entryNumberTotal: z.number().int().nonnegative(),
  canManageTeam: z.boolean(),
});

export async function pollSbStommeDiary(
  siteId: string,
  previous: z.input<typeof diaryPollState>,
) {
  const known = diaryPollState.parse(previous);
  return readAuthorizedDiary(siteId, "pollSbStommeDiary", async (context) => {
    const { tx, site, canManageTeam, trace } = context;
    if (known.canManageTeam === canManageTeam) {
      const totals = await trace.measure("entryTotals", () =>
        tx.sitediaryrecords.aggregate({
          where: diaryRecordScope(siteId, site.organizationId),
          _count: { _all: true },
          _sum: { diaryNumber: true },
        }),
      );
      if (
        totals._count._all === known.entryCount &&
        (totals._sum.diaryNumber ?? 0) === known.entryNumberTotal
      )
        return null;
    }
    return loadDiarySnapshot(context);
  });
}

const dateSchema = z.string().date();
const editSchema = z.object({
  entryId: z.string().min(1).optional(),
  revision: z.string().max(200).optional(),
  requestId: z.string().uuid().optional(),
  workerId: z.string().trim().min(1).max(250).optional(),
  date: dateSchema,
  workId: z.string().min(1).max(500),
  location: z.string().trim().max(250),
  minutes: z
    .number()
    .int()
    .min(0)
    .max(24 * 60),
  amount: z
    .string()
    .trim()
    .regex(/^(?:[0-9]{1,9}(?:[.,][0-9]{1,3})?)?$/)
    .transform((value) =>
      value === "" ? null : Number(value.replace(",", ".")),
    ),
  unit: z.string().trim().max(40),
  comments: z.string().trim().max(4000),
  weather: z.string().trim().max(1000),
  photoReceipts: sbStommeDiaryPhotoReceipts.default([]),
  removedPhotoUrls: z.array(z.string().min(1)).default([]),
});

export type SbStommeDiaryInput = z.input<typeof editSchema>;

type SbStommeDiarySaveResult =
  | { ok: true; id: string }
  | {
      ok: false;
      message: string;
      workAvailability?: { workId: string; remaining: number };
    };

async function pilotManager(
  tx: Prisma.TransactionClient,
  siteId: string,
  userId: string,
) {
  const access = await approvedActor(tx, siteId, { kind: "user", id: userId });
  if (!access || access.actor.role === "worker")
    throw new Error("Nav piekļuves projektam.");
  return {
    ...access,
    where: diaryRecordScope(siteId, access.organizationId),
  };
}

function failed(message: string) {
  return { ok: false as const, message };
}

const reportChanged =
  "Ieraksts ir mainījies. Atjaunojiet žurnālu un pārbaudiet datus vēlreiz.";
const invalidPhotos = "Fotoattēlus nevar apstiprināt. Pārbaudiet izvēlētos fotoattēlus.";

type WorkChoice = {
  id: string;
  name: string;
  label: string;
  unit: string;
  kind: "forma2" | "default";
  additionalWork?: boolean;
  cap: number | null;
  remaining?: number | null;
  position: DiaryPosition | null;
};

async function diaryEditorOptions(
  tx: Prisma.TransactionClient,
  siteId: string,
  organizationId: string,
) {
  const [site, analytics] = await Promise.all([
    tx.site.findFirst({
      where: { id: siteId, organizationId },
      select: {
        siteDiaryRecordsMap: true,
        geofencePolygon: true,
        geofenceMapLink: true,
      },
    }),
    tx.analytics.findUnique({
      where: { siteId },
      select: { currentWeekProgress: true },
    }),
  ]);
  if (!site) throw new Error("Nav piekļuves projektam.");
  const config = buildDefaultConstructionDiaryConfig({
    ...site,
    organizationId,
  });
  const progress = analytics?.currentWeekProgress as Prisma.JsonObject | null;
  const { document } = normalizeDefaultConstructionForma2State(
    progress?.[DEFAULT_CONSTRUCTION_FORMA2_ANALYTICS_KEY],
  );
  const forma2: WorkChoice[] = (document?.positions ?? [])
    .filter(({ kind, id, name }) => kind === "work" && id && name)
    .map((position) => ({
      id: `forma2:${position.id}`,
      name: position.name,
      label: [position.code, position.name].filter(Boolean).join(" · "),
      unit: position.unit ?? "",
      kind: "forma2",
      ...(position.additionalWork ? { additionalWork: true } : {}),
      cap: Number.isFinite(position.plannedQuantity)
        ? position.plannedQuantity
        : null,
      position: { documentId: document?.id ?? "", positionId: position.id },
    }));
  const configuredUnits = new Map(
    getDefaultConstructionProductivitySettings(config).works.map(
      ({ work, unit }) => [work, unit],
    ),
  );
  const extraChoices = forma2.filter((work) => work.additionalWork);
  const extraIds = new Set(
    extraChoices.map((work) => work.position?.positionId),
  );
  const manifest = getDefaultConstructionForma2WorkSyncManifest(config);
  const extraWorkKeys = new Set([
    ...extraChoices.map(({ name }) => normalizeForma2WorkOptionKey(name)),
    ...(manifest?.documentId === document?.id ? (manifest?.entries ?? []) : [])
      .filter(({ positionId }) => extraIds.has(positionId))
      .map(({ work }) => normalizeForma2WorkOptionKey(work)),
  ]);
  const defaults: WorkChoice[] = Object.values(
    config.Works?.DropDownOptions ?? {},
  )
    .filter(
      (work): work is string =>
        typeof work === "string" &&
        Boolean(work.trim()) &&
        !extraWorkKeys.has(normalizeForma2WorkOptionKey(work)),
    )
    .map((name) => ({
      id: `default:${name}`,
      name,
      label: name,
      unit: configuredUnits.get(name) ?? "",
      kind: "default",
      cap: null,
      position: null,
    }));
  return {
    works: [...forma2, ...defaults],
    hasWeatherLocation: Boolean(
      siteWeatherMapLocation(site.geofenceMapLink) ||
        (Array.isArray(site.geofencePolygon)
          ? site.geofencePolygon.length >= 3
          : site.geofencePolygon),
    ),
    locations: getDefaultConstructionDiaryLocations(site.siteDiaryRecordsMap),
  };
}

export async function getSbStommeDiaryEditor(siteId: string, entryId?: string) {
  const { id, given_name, family_name } = await requireUser();
  const managerName = [given_name?.trim(), family_name?.trim()]
    .filter(Boolean)
    .join(" ");
  return prisma.$transaction(
    async (tx) => {
      const { actor, organizationId, where } = await pilotManager(
        tx,
        siteId,
        id,
      );
      const [options, workers] = await Promise.all([
        diaryEditorOptions(tx, siteId, organizationId),
        entryId
          ? undefined
          : tx.workers.findMany({
              where: organizationWorkerWhere(organizationId),
              orderBy: [{ name: "asc" }, { surname: "asc" }, { id: "asc" }],
              select: { id: true, name: true, surname: true },
            }),
      ]);
      const record = entryId
        ? await tx.sitediaryrecords.findFirst({
            where: { id: entryId, ...where },
            select: diaryReviewFields,
          })
        : null;
      if (
        entryId &&
        (!record ||
          !isSubmittedDiaryWork(record) ||
          !canChangeEntry(actor, { ...record, siteId }, "edit"))
      ) {
        throw new Error("Ieraksts nav pieejams.");
      }
      const documentId = options.works.find(
        (work) => work.position && work.cap !== null,
      )?.position?.documentId;
      const usage = documentId
        ? workQuantityUsage(
            await readWorkQuantityReports(
              tx,
              { siteId, organizationId },
              { excludingId: record?.id },
            ),
            documentId,
          )
        : null;
      const works = options.works.map((work) =>
        work.position && usage
          ? {
              ...work,
              remaining:
                usage.budgetFor(work.position.positionId, work.unit, work.cap)
                  ?.remaining ?? null,
            }
          : work,
      );
      const { management, form } = diaryMetadata(record ?? {});
      const currentPosition =
        management?.position === undefined ? form : management.position;
      const currentChoice =
        currentPosition && works.find((work) =>
          work.position?.documentId === currentPosition.documentId &&
          work.position.positionId === currentPosition.positionId,
        );
      const entry = record
        ? {
            date: record.Date?.toISOString().slice(0, 10) ?? plannerToday(),
            workId: "current",
            currentWork: record.Works ?? "",
            ...(currentChoice ? { forma2WorkId: currentChoice.id } : {}),
            location: record.Location ?? "",
            minutes: Math.round((record.TimeInvolved ?? 0) * 60),
            amount: record.Amounts === null ? "" : String(record.Amounts),
            unit: record.Units ?? "",
            comments: record.Comments ?? "",
            photoUrls: normalizeDiaryPhotoUrls(record.Photos),
            weather: diaryMetadata(record).management?.weather ?? "",
            revision: diaryEntryRevision(record),
          }
        : null;
      return {
        ...options,
        works,
        ...(workers ? { workers, managerName } : {}),
        today: plannerToday(),
        requestId: randomUUID(),
        entry,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
}

export async function discardSbStommeDiaryPhotoUploads(
  siteId: string,
  requestId: string,
  receipts: string[],
  entryId?: string,
) {
  const { id } = await requireUser();
  const input = sbStommeDiaryPhotoUploadInput.safeParse({ siteId, requestId, entryId });
  const selected = sbStommeDiaryPhotoReceipts.safeParse(receipts);
  if (!input.success || !selected.success || !selected.data.length) return;
  const unused = await prisma.$transaction(async (tx) => {
    const { organizationId } = await pilotManager(tx, siteId, id);
    const uploads = readSbStommeDiaryPhotoReceipts(selected.data, {
      ...input.data,
      organizationId,
      userId: id,
    });
    if (!uploads) return [];
    const urls = uploads.map(({ url }) => url);
    const linkedUrls = { OR: [{ URL: { in: urls } }, { fileUrl: { in: urls } }] };
    const saved = await tx.sitediaryrecords.findFirst({
      where: entryId ? {
        OR: [{ organizationId }, { organizationId: null, siteId }],
        AND: [{ OR: [
          { Photos: { hasSome: urls } },
          { photoAttachments: { some: linkedUrls } },
        ] }],
      } : { id: requestId },
      select: { id: true },
    });
    if (saved) return [];
    return uploads.flatMap(({ key }) => key ? [{ key }] : []);
  });
  if (unused.length) await deleteWorkFormPhotos(unused);
}

function validAmount(amount: number | null, unit: string) {
  if (amount === null) return true;
  if (unit === "%") return amount <= 100;
  return (
    normalizeForma2QuantityUnit(unit) !== "gab" || Number.isInteger(amount)
  );
}

export async function saveSbStommeDiaryEntry(
  siteId: string,
  values: SbStommeDiaryInput,
): Promise<SbStommeDiarySaveResult> {
  const { id, given_name, family_name } = await requireUser();
  const editorName = [given_name, family_name].filter(Boolean).join(" ").trim();
  const parsed = editSchema.safeParse(values);
  if (!parsed.success) {
    return failed(
      parsed.error.issues.some(({ path }) =>
        path[0] === "photoReceipts" || path[0] === "removedPhotoUrls"
      )
        ? invalidPhotos
        : "Pārbaudiet darba datumu, ilgumu un apjomu.",
    );
  }
  const input = parsed.data;
  const workerId = input.workerId ?? null;

  return prisma.$transaction(
    async (tx) => {
      const { actor, organizationId, where } = await pilotManager(
        tx,
        siteId,
        id,
      );
      if (input.entryId && workerId)
        return failed("Darbinieku var izvēlēties tikai jaunam ierakstam.");
      const record = input.entryId
        ? await tx.sitediaryrecords.findFirst({
            where: { id: input.entryId, ...where },
            select: diaryReviewFields,
          })
        : null;
      if (
        input.entryId &&
        (!record ||
          !isSubmittedDiaryWork(record) ||
          !canChangeEntry(actor, { ...record, siteId }, "edit"))
      ) {
        return failed("Ieraksts nav pieejams.");
      }
      if (record && input.revision !== diaryEntryRevision(record))
        return failed(reportChanged);

      const requestId = input.requestId ?? randomUUID();
      if (!record && input.requestId) {
        const saved = await tx.sitediaryrecords.findFirst({
          where: {
            id: requestId,
            siteId,
            organizationId,
            archivedAt: null,
            userId: id,
            workerId,
          },
          select: { id: true },
        });
        if (saved) return { ok: true as const, id: saved.id };
      }

      if (workerId) {
        const worker = await tx.workers.findFirst({
          where: { id: workerId, ...organizationWorkerWhere(organizationId) },
          select: { id: true },
        });
        if (!worker)
          return failed("Izvēlieties darbinieku no savas organizācijas.");
      }

      const newPhotoUrls = readSbStommeDiaryPhotoUploads(input.photoReceipts, {
        siteId,
        organizationId,
        userId: id,
        requestId,
        entryId: input.entryId,
      });
      const savedPhotoUrls = record?.Photos ?? [];
      const savedPhotos = new Set(savedPhotoUrls);
      const removedPhotos = new Set(input.removedPhotoUrls);
      if (
        !newPhotoUrls ||
        input.removedPhotoUrls.some((url) => !savedPhotos.has(url)) ||
        newPhotoUrls.some((url) => savedPhotos.has(url))
      )
        return failed(invalidPhotos);
      const photoUrls = [
        ...savedPhotoUrls.filter((url) => !removedPhotos.has(url)),
        ...newPhotoUrls,
      ];
      const photoLimit = sbStommeDiaryPhotoLimit(
        record ? normalizeDiaryPhotoUrls(savedPhotoUrls).length : undefined,
      );
      if (normalizeDiaryPhotoUrls(photoUrls).length > photoLimit) {
        return failed(`Vienam ierakstam var pievienot līdz ${photoLimit} fotoattēliem.`);
      }

      const { works } = await diaryEditorOptions(tx, siteId, organizationId);
      const choice = works.find((work) => work.id === input.workId);
      const keepWork = input.workId === "current" && record;
      if (!choice && !keepWork) return failed("Izvēlieties projekta darbu.");
      const previous = diaryMetadata(record ?? {});
      const position = choice ? choice.position : previous.management?.position;
      const knownPosition = position === undefined ? previous.form : position;
      const contract =
        choice?.kind === "forma2"
          ? choice
          : works.find(
              (work) =>
                knownPosition &&
                work.position?.documentId === knownPosition.documentId &&
                work.position.positionId === knownPosition.positionId,
            );
      let unit =
        contract && input.unit !== "%"
          ? contract.unit
          : input.unit || choice?.unit || null;
      let amount = input.amount;
      const additionalPercentage =
        contract?.additionalWork && input.unit === "%" && contract.unit !== "%";
      if (additionalPercentage && contract) {
        if (
          contract.cap === null ||
          contract.cap <= 0 ||
          amount === null ||
          !Number.isInteger(amount) ||
          amount <= 0 ||
          amount > 100
        )
          return failed(
            "Procentiem vajadzīgs plānotais papildu darba apjoms un vesels skaitlis no 1 līdz 100.",
          );
        amount = quantityFromPlanPercentage(contract.cap, amount);
        unit = contract.unit;
        if (amount <= 0) return failed("Aprēķinātais apjoms ir pārāk mazs.");
      }
      if (!additionalPercentage && !validAmount(amount, unit ?? ""))
        return failed(
          "Pārbaudiet ievadīto apjomu un izvēlētās pozīcijas plānu.",
        );

      if (
        contract?.position &&
        contract.cap !== null &&
        unit &&
        amount !== null &&
        amount > 0 &&
        normalizeForma2QuantityUnit(unit) ===
          normalizeForma2QuantityUnit(contract.unit)
      ) {
        const reports = await readWorkQuantityReports(
          tx,
          { siteId, organizationId },
          { excludingId: record?.id, positionId: contract.position.positionId },
        );
        const usage = workQuantityUsage(reports, contract.position.documentId);
        const budget = usage.budgetFor(
          contract.position.positionId,
          unit,
          contract.cap,
        );
        if (
          budget &&
          !fitsWorkQuantityBudget(
            budget,
            usage.occurrences,
            {
              position: contract.position,
              date: input.date,
              location: input.location,
              quantity: amount,
              unit,
              shared: Boolean(record?.workerId && previous.form),
            },
            record,
          )
        ) {
          const remaining = new Intl.NumberFormat("lv-LV", {
            maximumFractionDigits: 6,
          }).format(budget.remaining);
          return {
            ...failed(`Atlikušais apjoms ${remaining} ${unit}.`),
            workAvailability: { workId: contract.id, remaining: budget.remaining },
          };
        }
      }

      const location = input.location || null;
      const date =
        record?.Date?.toISOString().slice(0, 10) === input.date
          ? record.Date
          : new Date(`${input.date}T00:00:00.000Z`);
      const savedAt = new Date().toISOString();
      const metadata = {
        ...previous.stored,
        ...(record &&
        diaryWorkTimeRange(record) &&
        input.minutes !== Math.round((record.TimeInvolved ?? 0) * 60)
          ? {
              sbStommeWorkForm: {
                ...workerReportMetadata(record),
                timeRange: null,
              },
            }
          : {}),
        sbStommeManagement: {
          ownWork: record
            ? (previous.management?.ownWork ?? false)
            : workerId === null,
          weather: input.weather || null,
          ...(position === undefined ? {} : { position }),
          savedByUserId: id,
          savedAt,
        },
      };
      const fields = {
        Date: date,
        Works: choice?.name ?? record?.Works ?? null,
        Location: location,
        TimeInvolved: input.minutes ? input.minutes / 60 : null,
        Amounts: amount,
        Units: unit,
        Comments: input.comments || null,
      };
      const attachments = newPhotoUrls.map((url) => ({
        siteId,
        organizationId,
        userId: id,
        Date: date,
        Location: location,
        Comment: fields.Comments,
        URL: url,
        fileUrl: url,
        mediaPurpose: PHOTO_MEDIA_PURPOSE_SITE_DIARY,
      }));
      const photoAttachments = {
        ...(attachments.length ? { create: attachments } : {}),
        ...(removedPhotos.size ? {
          deleteMany: {
            siteId,
            OR: where.OR,
            AND: [
              siteDiaryPhotoPurposeWhere(),
              { OR: [
                { URL: { in: input.removedPhotoUrls } },
                { fileUrl: { in: input.removedPhotoUrls } },
              ] },
            ],
          },
        } : {}),
      };
      const photoEdit = record && (attachments.length || removedPhotos.size)
        ? { Photos: photoUrls, photoAttachments }
        : {};
      const history = record
        ? appendDiaryEdit(
            record,
            { ...record, ...fields, ...photoEdit, evalMetadata: metadata },
            { kind: "user", id, ...(editorName ? { name: editorName } : {}) },
            savedAt,
          )
        : [];
      const data = {
        ...fields,
        ...photoEdit,
        evalMetadata: {
          ...metadata,
          ...(history.length ? { sbStommeEditHistory: history } : {}),
        },
        sbStommeApprovedAt: null,
        sbStommeApprovedByUserId: null,
      };

      if (!record) {
        const created = await tx.sitediaryrecords.create({
          data: {
            ...data,
            id: requestId,
            siteId,
            organizationId,
            userId: id,
            workerId,
            WorkersInvolved: input.minutes ? 1 : null,
            Photos: photoUrls,
            ...(attachments.length ? { photoAttachments: { create: attachments } } : {}),
          },
          select: { id: true },
        });
        return { ok: true as const, id: created.id };
      }

      if (
        diaryContentVersion({ ...record, ...data }) ===
        diaryContentVersion(record)
      )
        return { ok: true as const, id: record.id };
      await tx.sitediaryrecords.update({
        where: { id: record.id, ...where },
        data,
      });
      if (
        record.Date?.getTime() !== date?.getTime() ||
        record.Location !== location
      ) {
        await tx.photos.updateMany({
          where: {
            diaryRecordId: record.id,
            siteId,
            OR: where.OR,
          },
          data: { Date: date, Location: location },
        });
      }
      return { ok: true as const, id: record.id };
    },
    { isolationLevel: "Serializable" },
  );
}

export async function approveSbStommeDiaryEntry(
  siteId: string,
  entryId: string,
  revision: string,
) {
  const { id } = await requireUser();
  return prisma.$transaction(
    async (tx) => {
      const { actor, where } = await pilotManager(tx, siteId, id);
      const record = await tx.sitediaryrecords.findFirst({
        where: { id: entryId, ...where },
        select: diaryReviewFields,
      });
      if (
        !record ||
        !isSubmittedDiaryWork(record) ||
        !canChangeEntry(actor, { ...record, siteId }, "approve")
      )
        return failed("Apstiprināšanai vajadzīgs iesniegts darba ieraksts.");
      const currentRevision = diaryEntryRevision(record);
      const version = diaryContentVersion(record);
      const approved = isDiaryApprovalCurrent(record);
      if (
        revision !== currentRevision &&
        (!approved || revision.split(":", 1)[0] !== version)
      )
        return failed(reportChanged);
      if (approved) return { ok: true as const, revision: currentRevision };

      const approval = {
        sbStommeApprovedAt: new Date(),
        sbStommeApprovedByUserId: id,
        evalMetadata: {
          ...diaryMetadata(record).stored,
          sbStommeApprovedVersion: version,
        },
      };
      await tx.sitediaryrecords.update({
        where: { id: record.id, ...where },
        data: approval,
      });
      return {
        ok: true as const,
        revision: diaryEntryRevision({ ...record, ...approval }),
      };
    },
    { isolationLevel: "Serializable" },
  );
}

function dailyWeatherText(hours: SiteDayWeatherHour[]) {
  const number = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 1 });
  const temp = hours.flatMap(({ temperatureC }) =>
    temperatureC === null ? [] : [temperatureC],
  );
  const wind = hours.flatMap(({ windSpeedMs }) =>
    windSpeedMs === null ? [] : [windSpeedMs],
  );
  const rain = hours.flatMap(({ precipitationMm }) =>
    precipitationMm === null ? [] : [precipitationMm],
  );
  const low = Math.min(...temp);
  const high = Math.max(...temp);
  const format = (value: number) => number.format(value).replace(/^-/, "−");
  return [
    temp.length &&
      `${low === high ? format(low) : `${format(low)} līdz ${format(high)}`} °C`,
    wind.length && `vējš līdz ${format(Math.max(...wind))} m/s`,
    rain.length &&
      `nokrišņi ${format(rain.reduce((sum, value) => sum + value, 0))} mm`,
  ]
    .filter(Boolean)
    .join(", ");
}

export async function getSbStommeDiaryWeather(siteId: string, date: string) {
  const { id } = await requireUser();
  const day = dateSchema.safeParse(date).data;
  if (!day) return failed("Izvēlieties darba datumu.");

  const site = await prisma.$transaction(async (tx) => {
    const { organizationId } = await pilotManager(tx, siteId, id);
    return tx.site.findFirst({
      where: { id: siteId, organizationId },
      select: { geofencePolygon: true, geofenceMapLink: true },
    });
  });

  try {
    const point = siteWeatherMapLocation(site?.geofenceMapLink ?? null);
    if (point) {
      const text = dailyWeatherText(
        await fetchSiteWeatherDay(day, plannerToday(), point),
      );
      if (text) return { ok: true as const, weather: text };
      return failed("Izvēlētajam datumam laikapstākļu datu nav.");
    }
    if (site?.geofencePolygon) {
      const { getSiteDayWeather } = await import("./site-diary-actions");
      const weather = await getSiteDayWeather({ siteId, dayISO: day });
      const text = dailyWeatherText(weather.hours);
      if (text) return { ok: true as const, weather: text };
      if (weather.unavailableReason === "provider")
        return failed("Laikapstākļu dati pašlaik nav pieejami.");
      if (!weather.unavailableReason)
        return failed("Izvēlētajam datumam laikapstākļu datu nav.");
    }
  } catch {
    return failed("Laikapstākļu dati pašlaik nav pieejami.");
  }
  return {
    ...failed("Laikapstākļu ielasīšanai vajadzīgas projekta koordinātas."),
    needsLocation: true as const,
  };
}
