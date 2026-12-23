/** @jest-environment node */

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import * as XLSX from "xlsx";
import {
	buildClientAdditionalSource,
	readClientAdditionalSource,
	selectClientAdditionalPhotos,
} from "./client-additional-data";
import { buildClientAdditionalPdf } from "./client-additional-pdf";
import {
	clientAdditionalExportSchema,
	clientAdditionalPeriod,
	totalClientAdditionalQuantity,
} from "./client-additional-report";
import { translateClientAdditionalWorks } from "./client-additional-translation";
import { buildClientAdditionalWorkbook } from "./client-additional-workbook";
import {
	clientReportPhoto,
	loadClientReportPhoto,
} from "./client-report-media";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const period = { from: "2026-12-01", through: "2026-12-31" };
const day = new Date("2026-12-15T00:00:00.000Z");
const position = (id: string, additionalWork = true) => ({
	id,
	code: additionalWork ? "PD-1" : "1.1",
	categoryCode: additionalWork ? "PD" : "1",
	categoryName: additionalWork ? "Papildu darbi" : "Contract",
	kind: "work",
	name: additionalWork ? "Repair railing" : "Contract railing",
	unit: "m",
	additionalWork,
	plannedQuantity: 50,
	plannedWorkCost: 9999,
	hourlyRate: 9998,
});
const analytics = {
	defaultConstructionForma2: {
		document: {
			id: "doc",
			positions: [position("extra"), position("regular", false)],
		},
		allocations: [
			{
				sourceType: "work",
				sourceId: "reassigned-extra",
				positionId: "extra",
				method: "manual",
				overrideJournalPosition: true,
			},
			{
				sourceType: "work",
				sourceId: "reassigned-regular",
				positionId: "regular",
				method: "manual",
				overrideJournalPosition: true,
			},
		],
	},
};
const photo = (name: string) => `https://files.ufs.sh/f/${name}`;
const form = (positionId: string) => ({
	sbStommeWorkForm: { documentId: "doc", positionId },
});
function diary(id: string, overrides: Record<string, unknown> = {}) {
	return {
		id,
		diaryNumber: 1,
		Date: day,
		Works: "PD-1 Papildu darbi - Repair railing",
		Location: "A1",
		Amounts: 3.25,
		Units: "m",
		WorkersInvolved: 1,
		TimeInvolved: 8,
		Comments: "Damaged railing. Internal cost: 1200 SEK",
		Comments_Custom_1: null,
		workerId: id,
		userId: null,
		sbStommeApprovedAt: day,
		sbStommeApprovedByUserId: "foreman",
		evalMetadata: form("extra"),
		Photos: [] as string[],
		photoAttachments: [] as { fileUrl: string | null }[],
		...overrides,
	} as Parameters<typeof buildClientAdditionalSource>[0]["records"][number];
}
const project = {
	projectName: "Barkaby",
	analytics,
	siteDiaryRecordsMap: {},
	period,
};

function source() {
	return buildClientAdditionalSource({
		...project,
		records: [
			diary("a", { Photos: [photo("a"), photo("same")] }),
			diary("b", {
				Photos: [photo("same"), photo("b")],
				Comments: "Fixing removed.",
				photoAttachments: [{ fileUrl: photo("attachment") }],
			}),
			diary("manager", {
				Location: "A2",
				Amounts: 2,
				workerId: null,
				userId: "manager",
				evalMetadata: {
					sbStommeManagement: {
						ownWork: true,
						weather: null,
						position: { documentId: "doc", positionId: "extra" },
					},
				},
			}),
			diary("first-day", {
				Date: new Date("2026-12-01T00:00:00.000Z"),
				Amounts: 1,
			}),
			diary("last-day", {
				Date: new Date("2026-12-31T00:00:00.000Z"),
				Amounts: 0.5,
			}),
			diary("regular", {
				Works: "Papildu darbi",
				evalMetadata: form("regular"),
				Photos: [photo("regular")],
			}),
			diary("unlinked", {
				Works: "Papildu darbi",
				evalMetadata: null,
				Photos: [photo("unlinked")],
			}),
			diary("pending", {
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
				Photos: [photo("pending")],
			}),
			diary("stale-approval", {
				evalMetadata: {
					...form("extra"),
					sbStommeApprovedVersion: "stale",
				},
			}),
			diary("before", { Date: new Date("2026-11-30T00:00:00.000Z") }),
			diary("after", { Date: new Date("2027-01-01T00:00:00.000Z") }),
			diary("reassigned-extra", {
				evalMetadata: form("regular"),
				Location: "A3",
				Amounts: 4,
			}),
			diary("reassigned-regular", {
				evalMetadata: form("extra"),
				Location: "A4",
				Amounts: 100,
			}),
			diary("wrong-unit", { Units: "gab", Location: "A5" }),
		],
	});
}

it("imports only approved Forma 2 additional work within the requested calendar period and counts shared physical work once with all its photos", () => {
	const result = source();
	expect(result.pendingCount).toBe(2);
	expect(result.works).toHaveLength(1);
	const [work] = result.works;
	expect(work).toMatchObject({
		id: "extra",
		code: "PD-1",
		name: "Repair railing",
		unit: "m",
	});
	expect(work.entries).toHaveLength(6);
	expect(totalClientAdditionalQuantity(work)).toBe(10.75);
	const shared = work.entries.find(
		(entry) => entry.date === "2026-12-15" && entry.location === "A1",
	);
	expect(shared).toMatchObject({ quantity: 3.25 });
	expect(shared?.description).toContain("Fixing removed");
	expect(work.entries.find((entry) => entry.location === "A5")?.quantity).toBe(
		null,
	);
	expect(result.photos.map(({ url }) => url).sort()).toEqual(
		["a", "attachment", "b", "same"].map(photo).sort(),
	);
	expect(
		result.photos.every((image) => image.entryIds.includes(shared?.id ?? "")),
	).toBe(true);
	const serialized = JSON.stringify(result);
	for (const secret of ["1200 SEK", "9999", "9998", "TimeInvolved", "workerId"])
		expect(serialized).not.toContain(secret);
});

it("reads the project diary in one inclusive date range with only scoped, attached diary photos", async () => {
	const tx = {
		analytics: {
			findUnique: jest
				.fn()
				.mockResolvedValue({ currentWeekProgress: analytics }),
		},
		sitediaryrecords: { findMany: jest.fn().mockResolvedValue([diary("a")]) },
	};
	await expect(
		readClientAdditionalSource(
			tx as never,
			{
				id: "site",
				name: "Barkaby",
				organizationId: "org",
				siteDiaryRecordsMap: {},
			},
			period,
		),
	).resolves.toMatchObject({ works: [{ id: "extra" }] });
	expect(tx.analytics.findUnique).toHaveBeenCalledWith(
		expect.objectContaining({ where: { siteId: "site" } }),
	);
	expect(tx.sitediaryrecords.findMany).toHaveBeenCalledWith({
		where: expect.objectContaining({
			siteId: "site",
			archivedAt: null,
			OR: [{ organizationId: "org" }, { organizationId: null }],
			Date: { gte: new Date("2026-12-01"), lt: new Date("2027-01-01") },
		}),
		orderBy: expect.any(Array),
		select: expect.objectContaining({
			photoAttachments: expect.objectContaining({
				where: expect.objectContaining({
					siteId: "site",
					OR: [{ organizationId: "org" }, { organizationId: null }],
				}),
			}),
		}),
	});
});

it.each([
	["st", "h"],
	["hour", "h"],
	["h", "h"],
	["min", "min"],
])(
	"shows the billable Forma 2 quantity in %s without exposing the worker's recorded time",
	(unit, clientUnit) => {
		const result = buildClientAdditionalSource({
			...project,
			analytics: {
				defaultConstructionForma2: {
					document: { id: "doc", positions: [{ ...position("extra"), unit }] },
				},
			},
			records: [
				diary("a", {
					Units: unit,
					Amounts: 5,
					TimeInvolved: 8,
					Comments: "8 h šodien menedžēju darbiniekus",
				}),
			],
		});
		expect(result.works).toEqual([
			expect.objectContaining({
				unit: clientUnit,
				entries: [
					expect.objectContaining({
						quantity: 5,
						description: "šodien menedžēju darbiniekus",
					}),
				],
			}),
		]);
		expect(
			clientAdditionalExportSchema.safeParse({
				period,
				works: result.works,
				language: "sv",
				format: "pdf",
				photoKeys: [],
			}).success,
		).toBe(true);
		expect(selectClientAdditionalPhotos(result, result.works, [])).toEqual([]);
		expect(JSON.stringify(result)).not.toContain("8 h");
	},
);

it("validates the week, complete month, custom date range, edited work identities, public text and ten-photo selection", () => {
	expect(clientAdditionalPeriod({ type: "week", date: "2026-12-17" })).toEqual({
		from: "2026-12-14",
		through: "2026-12-20",
	});
	expect(clientAdditionalPeriod({ type: "month", month: "2028-02" })).toEqual({
		from: "2028-02-01",
		through: "2028-02-29",
	});
	expect(
		clientAdditionalPeriod({
			type: "range",
			from: period.from,
			through: period.through,
		}),
	).toEqual(period);
	const data = source();
	const edited = {
		...data.works[0],
		name: "Railing repairs",
		entries: data.works[0].entries.map((entry) => ({
			...entry,
			description: "Customer information",
		})),
	};
	const input = {
		period,
		works: [edited],
		language: "en",
		format: "pdf",
		photoKeys: [data.photos[0].key],
	};
	expect(clientAdditionalExportSchema.safeParse(input).success).toBe(true);
	expect(selectClientAdditionalPhotos(data, [edited], input.photoKeys)).toEqual(
		[
			expect.objectContaining({
				photo: data.photos[0],
				reference: expect.stringContaining("PD-1"),
			}),
		],
	);
	expect(() =>
		selectClientAdditionalPhotos(data, [edited], ["foreign"]),
	).toThrow();
	expect(() =>
		selectClientAdditionalPhotos(data, [{ ...edited, id: "regular" }], []),
	).toThrow();
	expect(() =>
		selectClientAdditionalPhotos(data, [{ ...edited, unit: "h" }], []),
	).toThrow();
	expect(() =>
		selectClientAdditionalPhotos(
			data,
			[
				{
					...edited,
					entries: edited.entries.filter(
						(entry) => !data.photos[0].entryIds.includes(entry.id),
					),
				},
			],
			input.photoKeys,
		),
	).toThrow();
	for (const invalid of [
		{ ...input, works: [{ ...edited, name: "Cost 1000 SEK" }] },
		{
			...input,
			works: [
				{
					...edited,
					entries: [{ ...edited.entries[0], description: "We used 8 hours" }],
				},
			],
		},
		{
			...input,
			works: [{ ...edited, entries: [edited.entries[0], edited.entries[0]] }],
		},
		{ ...input, photoKeys: Array.from({ length: 11 }, (_, i) => String(i)) },
		{ ...input, period: { from: period.through, through: period.from } },
	])
		expect(clientAdditionalExportSchema.safeParse(invalid).success).toBe(false);
});

it("translates only editable fields, preserving work codes, dates and quantities", async () => {
	const { works } = source();
	const transport = jest.fn(
		async (_language, texts: { key: string; text: string }[]) =>
			texts.map((item) => ({
				...item,
				text: item.text === "Repair railing" ? "Reparera räcke" : item.text,
			})),
	);
	const translated = await translateClientAdditionalWorks(
		works,
		"sv",
		transport,
	);
	expect(translated).toEqual([{ ...works[0], name: "Reparera räcke" }]);
	expect(
		transport.mock.calls.flatMap(([, texts]) => texts).map(({ text }) => text),
	).not.toContain("PD-1");
	const pieces = await translateClientAdditionalWorks(
		[{ ...works[0], unit: "gab" }],
		"sv",
		transport,
	);
	expect(pieces[0]).toMatchObject({
		unit: "st",
		entries: works[0].entries,
	});
	expect(
		transport.mock.calls.flatMap(([, texts]) => texts).map(({ text }) => text),
	).not.toContain("gab");
});

it("loads an authorized photo as bounded JPEG bytes and refuses unsupported photo URLs before fetching", async () => {
	const png = await sharp({
		create: { width: 1600, height: 1200, channels: 3, background: "#397284" },
	})
		.png()
		.toBuffer();
	const candidate = clientReportPhoto(photo("sample"), period.from, "PD-1");
	if (!candidate) throw new Error("Missing test photo");
	const fetcher = jest
		.spyOn(global, "fetch")
		.mockResolvedValue(new Response(new Uint8Array(png), { status: 200 }));
	try {
		const image = await loadClientReportPhoto(candidate, 320 * 1024);
		expect(image.width).toBeLessThanOrEqual(1400);
		expect(image.height).toBeLessThanOrEqual(1000);
		expect(image.jpeg.byteLength).toBeLessThan(320 * 1024);
		expect((await sharp(image.jpeg).metadata()).format).toBe("jpeg");
		expect(fetcher).toHaveBeenCalledWith(
			expect.any(URL),
			expect.objectContaining({ redirect: "error", cache: "no-store" }),
		);
		await expect(
			loadClientReportPhoto({
				...candidate,
				url: "https://unrelated.example/photo",
			}),
		).rejects.toThrow("Foto nav pieejams");
		expect(fetcher).toHaveBeenCalledTimes(1);
	} finally {
		fetcher.mockRestore();
	}
});

it("creates readable PDF pages and a numeric Excel summary, detail sheet and embedded selected images in Swedish", async () => {
	const { works } = source();
	const jpeg = await sharp({
		create: { width: 400, height: 300, channels: 3, background: "#397284" },
	})
		.jpeg()
		.toBuffer();
	const photos = Array.from({ length: 10 }, (_, index) => ({
		reference: "PD-1 · 2026-12-15",
		jpeg,
		width: 400,
		height: 300,
		key: String(index),
	}));
	const report = {
		projectName: "Barkaby",
		period,
		language: "sv" as const,
		works: [{ ...works[0], name: "=Reparera räcke" }],
		photos,
	};
	const pdf = await PDFDocument.load(await buildClientAdditionalPdf(report));
	expect(pdf.getPageCount()).toBeGreaterThan(2);
	expect(
		pdf.getPages().every((page) => Math.abs(page.getWidth() - 595.28) < 1),
	).toBe(true);
	const bytes = await buildClientAdditionalWorkbook(report);
	const workbook = XLSX.read(bytes, { type: "array", cellNF: true });
	expect(workbook.SheetNames).toEqual(["Sammanställning", "Arbeten", "Bilder"]);
	const summary = XLSX.utils.sheet_to_json(workbook.Sheets.Sammanställning, {
		header: 1,
	});
	expect(summary).toContainEqual(
		expect.arrayContaining(["PD-1", "=Reparera räcke", "m", 10.75]),
	);
	const details = XLSX.utils.sheet_to_json(workbook.Sheets.Arbeten, {
		header: 1,
	});
	expect(details).toContainEqual(
		expect.arrayContaining(["PD-1", "2026-12-15", "A1", 3.25]),
	);
	expect(workbook.Sheets.Arbeten.E6).toMatchObject({
		t: "n",
		v: 1,
		z: "0",
		w: "1",
	});
	expect(workbook.Sheets.Arbeten.E7).toMatchObject({
		t: "n",
		v: 3.25,
		w: "3.25",
	});
	const archive = XLSX.CFB.read(Buffer.from(bytes), { type: "buffer" });
	expect(
		archive.FullPaths.filter((path: string) =>
			/xl\/media\/.*\.jpg$/u.test(path),
		),
	).toHaveLength(10);
	expect(
		archive.FullPaths.some((path: string) =>
			/xl\/drawings\/_rels\/drawing1.xml.rels$/u.test(path),
		),
	).toBe(true);
});

it("continues long client work descriptions across A4 pages without requiring a shorter report", async () => {
	const work = source().works[0];
	const bytes = await buildClientAdditionalPdf({
		projectName: "Barkaby",
		period,
		language: "en",
		works: [
			{
				...work,
				entries: [
					{
						...work.entries[0],
						description: "Inspect the completed installation. ".repeat(160),
					},
				],
			},
		],
		photos: [],
	});
	expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
});
