/** @jest-environment node */

import { PDFDocument, PDFPage } from "pdf-lib";
import sharp from "sharp";
import {
	contentFingerprint,
	translateClientReportTexts,
	translateClientWeeklyContent,
	translateDeviationReportTexts,
} from "./client-report-translation";
import {
	buildClientWeeklySource,
	readClientWeeklySource,
} from "./client-weekly-data";
import {
	buildClientWeeklyPdf,
	loadClientPdfPhotos,
	WeeklyReportOverflowError,
} from "./client-weekly-pdf";
import {
	clientIsoWeek,
	clientWeek,
	clientWeeklyContentSchema,
	clientWeeklyReportFilename,
	clientWeeklySaveSchema,
	emptyClientWeeklyContent,
} from "./client-weekly-report";

jest.mock("@/lib/utils/db", () => ({ prisma: {} }));

const week = clientWeek("2026-12-17");
const day = new Date("2026-12-15T00:00:00Z");
const form = { sbStommeWorkForm: { documentId: "doc", positionId: "p1" } };

it("uses the ISO reporting week at year boundaries and names the PDF by project and full week", () => {
	const selected = clientWeek("2026-12-21");
	expect(clientIsoWeek(selected)).toMatchObject({
		year: 2026,
		number: 52,
		identifier: "2026-W52",
	});
	expect(clientIsoWeek(clientWeek("2027-01-01"))).toMatchObject({
		year: 2026,
		number: 53,
		identifier: "2026-W53",
	});
	expect(clientIsoWeek(clientWeek("2025-12-29"))).toMatchObject({
		year: 2026,
		number: 1,
		identifier: "2026-W01",
	});
	expect(clientWeeklyReportFilename("Barkaby", selected, "en")).toBe(
		"barkaby-weekly-site-report-2026-W52-2026-12-21_2026-12-27-en.pdf",
	);
	expect(
		clientWeeklyReportFilename(
			"Ångström / Hus Ä",
			clientWeek("2027-01-01"),
			"sv",
		),
	).toBe("angstrom-hus-a-veckorapport-2026-W53-2026-12-28_2027-01-03-sv.pdf");
});

function diary(id: string, extra: Record<string, unknown> = {}) {
	return {
		id,
		diaryNumber: 1,
		Date: day,
		Works: "Install columns",
		Location: "First floor",
		Amounts: 3,
		Units: "gab",
		WorkersInvolved: 1,
		TimeInvolved: 8,
		Comments: "Internal: 8 hours, 1200 SEK",
		Comments_Custom_1: null,
		workerId: id,
		userId: null,
		sbStommeApprovedAt: day,
		sbStommeApprovedByUserId: "manager",
		evalMetadata: form,
		Photos: [],
		...extra,
	} as Parameters<typeof buildClientWeeklySource>[0]["records"][number];
}

const photoUrl = (name: string) => `https://files.ufs.sh/f/${name}`;
function taggedWeeklySource() {
	return buildClientWeeklySource({
		week,
		projectName: "Barkaby",
		analytics: {
			defaultConstructionForma2: {
				document: {
					id: "doc",
					positions: [
						{
							id: "p1",
							code: "1.1",
							name: "Install columns",
							kind: "work",
							unit: "gab",
						},
						{
							id: "extra",
							code: "PD-2",
							name: "Additional panel",
							kind: "work",
							unit: "gab",
							additionalWork: true,
						},
					],
				},
			},
		},
		siteDiaryRecordsMap: {},
		records: [
			diary("a", { diaryNumber: 101, Photos: [photoUrl("shared")] }),
			diary("b", {
				diaryNumber: 102,
				Photos: [photoUrl("worker-b")],
				photoAttachments: [{ fileUrl: photoUrl("nested-attachment") }],
			}),
			diary("extra", {
				diaryNumber: 103,
				Date: new Date("2026-12-16T00:00:00Z"),
				Works: "Additional panel",
				Amounts: 2,
				evalMetadata: {
					sbStommeWorkForm: { documentId: "doc", positionId: "extra" },
				},
				Photos: [photoUrl("extra")],
			}),
			diary("delay", {
				diaryNumber: 104,
				Date: new Date("2026-12-17T00:00:00Z"),
				Works: "Kavēšanās",
				Comments: "Delivery arrived late.",
				Units: "h",
				evalMetadata: null,
				Photos: [photoUrl("delay")],
			}),
			diary("pending", {
				diaryNumber: 105,
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
				Photos: [photoUrl("pending")],
			}),
		],
		deviations: [
			{
				number: 12,
				description: "Cracked surface. Estimated cost 500 SEK.",
				proposedFix: "Repair",
				createdAt: day,
				resolvedAt: null,
				photos: [photoUrl("shared"), photoUrl("deviation")],
			},
		],
		inspections: [
			{
				number: 3,
				inspectionDate: day,
				problems: ["damage", "specification"],
				description: "Damaged panel",
				photos: [photoUrl("inspection"), photoUrl("shared")],
			},
			{
				number: 4,
				inspectionDate: day,
				problems: [],
				description: "Delivery checked",
				photos: [photoUrl("clean-inspection")],
			},
		],
		gallery: [
			{
				fileUrl: photoUrl("attached"),
				Date: null,
				Location: "Unrelated gallery label",
				diaryRecordId: "b",
			},
			{
				fileUrl: photoUrl("late-attachment"),
				Date: new Date("2026-12-22T00:00:00Z"),
				Location: null,
				diaryRecordId: "a",
			},
			{
				fileUrl: photoUrl("shared"),
				Date: day,
				Location: "Gallery",
				diaryRecordId: null,
			},
			{
				fileUrl: photoUrl("pending-linked"),
				Date: day,
				Location: null,
				diaryRecordId: "pending",
			},
			{
				fileUrl: photoUrl("site"),
				Date: day,
				Location: "A1",
				diaryRecordId: null,
			},
		],
	});
}

it("keeps precise photo origins for every weekly category, including shared reports, approved inspections and late gallery attachments", () => {
	const source = taggedWeeklySource();
	const photo = (name: string) =>
		source.photos.find((item) => item.url === photoUrl(name));
	expect(source.content.days[1]).toContain("WR-000101");
	expect(source.content.days[1]).toContain("3 gab");
	expect(source.content.days[1]).not.toContain("6 gab");
	expect(source.content.days[1]).toContain("PK-0004");
	expect(source.content.additionalWorks).toContain("WR-000103");
	expect(source.content.delays).toContain("WR-000104");
	expect(source.content.deviations).toContain("N-0012");
	expect(source.content.defects).toContain("PK-0003");
	expect(source.content.nonconformities).toContain("PK-0003");
	expect(photo("shared")?.sources).toEqual([
		expect.objectContaining({
			kind: "work",
			reference: "WR-000101",
			positionCode: "1.1",
		}),
		expect.objectContaining({ kind: "deviation", reference: "N-0012" }),
		expect.objectContaining({ kind: "inspection", reference: "PK-0003" }),
	]);
	for (const name of ["worker-b", "attached", "nested-attachment"]) {
		expect(photo(name)?.sources).toEqual([
			expect.objectContaining({
				kind: "work",
				reference: "WR-000102",
				reportReference: "WR-000101",
				positionCode: "1.1",
				date: "2026-12-15",
			}),
		]);
		expect(photo(name)?.label).toContain("Install columns");
	}
	expect(photo("late-attachment")?.date).toBe("2026-12-15");
	expect(photo("extra")?.sources).toEqual([
		expect.objectContaining({
			kind: "additionalWork",
			reference: "WR-000103",
			positionCode: "PD-2",
		}),
	]);
	expect(photo("delay")?.sources).toEqual([
		expect.objectContaining({ kind: "delay", reference: "WR-000104" }),
	]);
	expect(photo("inspection")?.sources).toEqual([
		expect.objectContaining({ kind: "inspection", reference: "PK-0003" }),
	]);
	expect(photo("clean-inspection")?.sources).toEqual([
		expect.objectContaining({ kind: "inspection", reference: "PK-0004" }),
	]);
	expect(photo("site")?.sources).toEqual([
		expect.objectContaining({ kind: "site", label: "A1" }),
	]);
	expect(photo("pending")).toBeUndefined();
	expect(photo("pending-linked")).toBeUndefined();
	expect(JSON.stringify(source)).not.toContain("500 SEK");
});

it("reads gallery photos from approved-week diary sources even if the image's own date is missing or outside the week", async () => {
	const tx = {
		analytics: { findUnique: jest.fn().mockResolvedValue(null) },
		sitediaryrecords: { findMany: jest.fn().mockResolvedValue([]) },
		sbStommeDeviation: { findMany: jest.fn().mockResolvedValue([]) },
		sbStommeInspection: { findMany: jest.fn().mockResolvedValue([]) },
		photos: { findMany: jest.fn().mockResolvedValue([]) },
	};
	await readClientWeeklySource(
		tx as never,
		{
			id: "site",
			organizationId: "organization",
			name: "Barkaby",
			siteDiaryRecordsMap: {},
		},
		week,
	);
	const where = tx.photos.findMany.mock.calls[0][0].where;
	expect(where).toMatchObject({
		siteId: "site",
		OR: [{ organizationId: "organization" }, { organizationId: null }],
		diaryRecordId: null,
		Date: { gte: new Date("2026-12-14"), lt: new Date("2026-12-21") },
	});
	expect(
		tx.sitediaryrecords.findMany.mock.calls[0][0].select.photoAttachments,
	).toMatchObject({
		where: {
			siteId: "site",
			OR: [{ organizationId: "organization" }, { organizationId: null }],
		},
		select: { fileUrl: true },
	});
	expect(
		tx.sitediaryrecords.findMany.mock.calls[0][0].select.photoAttachments.where,
	).not.toHaveProperty("Date");
});

it("creates an approved client-facing calendar week, counts a shared physical quantity once, and excludes private details", () => {
	const result = buildClientWeeklySource({
		week,
		projectName: "Barkaby",
		analytics: {
			defaultConstructionForma2: {
				document: {
					id: "doc",
					positions: [
						{
							id: "p1",
							name: "Install columns",
							kind: "work",
							unit: "gab",
							plannedQuantity: 100,
							laborNormHoursPerUnit: 10,
							hourlyRate: 9999,
						},
						{
							id: "extra",
							name: "Additional panel",
							kind: "work",
							unit: "gab",
							additionalWork: true,
						},
					],
				},
			},
		},
		siteDiaryRecordsMap: {},
		records: [
			diary("a", { Photos: ["https://files.ufs.sh/f/photo-one"] }),
			diary("b"),
			diary("pending", {
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
			}),
			diary("extra", {
				Works: "Additional panel",
				Amounts: 2,
				evalMetadata: {
					sbStommeWorkForm: { documentId: "doc", positionId: "extra" },
				},
			}),
			diary("delay", {
				Works: "Kavēšanās",
				Comments: "Delivery arrived late. Internal charge: 900 EUR",
				Amounts: 1,
				Units: "h",
				evalMetadata: null,
			}),
			diary("pending-other", {
				Works: "Unapproved work",
				Amounts: 50,
				sbStommeApprovedAt: null,
				sbStommeApprovedByUserId: null,
			}),
		],
		deviations: [
			{
				number: 12,
				description: "Cracked surface. Estimated cost 500 SEK.",
				proposedFix: "Repair the surface",
				createdAt: day,
				resolvedAt: null,
				photos: ["https://files.ufs.sh/f/photo-two"],
			},
		],
		inspections: [
			{
				number: 3,
				inspectionDate: day,
				problems: ["damage"],
				description: "Damaged panel",
				photos: [],
			},
			{
				number: 4,
				inspectionDate: day,
				problems: ["specification"],
				description: "Wrong size",
				photos: [],
			},
		],
		gallery: [],
	});
	expect(week.start).toBe("2026-12-14");
	expect(week.through).toBe("2026-12-20");
	expect(result.content.days).toHaveLength(7);
	expect(result.content.days[1]).toContain("3 gab");
	expect(result.content.days[1]).not.toContain("6 gab");
	expect(result.content.additionalWorks).toContain("Additional panel");
	expect(result.content.delays).toContain("Delivery arrived late");
	expect(result.content.deviations).toContain("Cracked surface");
	expect(result.content.defects).toContain("Damaged panel");
	expect(result.content.nonconformities).toContain("Wrong size");
	expect(result.photos).toHaveLength(2);
	const serialized = JSON.stringify(result);
	for (const privateValue of [
		"8 hours",
		"1200",
		"9999",
		"900 EUR",
		"500 SEK",
		"Unapproved work",
		"TimeInvolved",
		"hourlyRate",
	])
		expect(serialized).not.toContain(privateValue);
	expect(clientWeeklyContentSchema.safeParse(result.content).success).toBe(
		true,
	);
});

it("rejects internal hours and money in free-text client reports and more than two selected photos", () => {
	const english = emptyClientWeeklyContent();
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			delays: "We used 8 hours",
		}).success,
	).toBe(false);
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			deviations: "Cost 1000 SEK",
		}).success,
	).toBe(false);
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			additionalWorks: "Montering 3 st, 25 m²",
		}).success,
	).toBe(true);
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			deviations: "Работа заняла 8 часов, затраты 500",
		}).success,
	).toBe(false);
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			deviations: "7 h. / 500:-",
		}).success,
	).toBe(false);
	expect(
		clientWeeklyContentSchema.safeParse({
			...english,
			deviations: "Kostnad: 1 200 kronor",
		}).success,
	).toBe(false);
	expect(
		clientWeeklySaveSchema.safeParse({
			week: week.start,
			revision: 0,
			english,
			swedish: null,
			photoKeys: ["a", "b", "c"],
		}).success,
	).toBe(false);
});

it("includes the actual description of a generic additional work and both categories of a mixed inspection", () => {
	const result = buildClientWeeklySource({
		week,
		projectName: "Barkaby",
		analytics: null,
		siteDiaryRecordsMap: {},
		records: [
			diary("extra", {
				Works: "Papildu darbi",
				Comments: "Repair the railing. Затраты 500.",
				Amounts: 2,
				evalMetadata: null,
			}),
		],
		deviations: [],
		inspections: [
			{
				number: 7,
				inspectionDate: day,
				problems: ["damage", "specification"],
				description: "Damaged element of the wrong size",
				photos: [],
			},
		],
		gallery: [],
	});
	expect(result.content.additionalWorks).toContain("Repair the railing");
	expect(result.content.additionalWorks).not.toContain("500");
	expect(result.content.defects).toContain("Damage");
	expect(result.content.nonconformities).toContain("Specification mismatch");
});

it("translates only editable client text, preserves numerical facts and validates the translated content", async () => {
	const source = {
		...emptyClientWeeklyContent(),
		days: ["Install 3 columns, 12.5 m2", "", "", "", "", "", ""],
		defects: "Damaged panel",
	};
	const translate = jest.fn(
		async (_language, texts: { key: string; text: string }[]) =>
			texts.map(({ key, text }) => ({
				key,
				text: text.includes("columns")
					? "Montera 3 pelare, 12,5 m²"
					: "Skadad panel",
			})),
	);
	const result = await translateClientWeeklyContent(source, "sv", translate);
	expect(result.sourceFingerprint).toBe(contentFingerprint(source));
	expect(result.content.days[0]).toBe("Montera 3 pelare, 12,5 m²");
	expect(result.content.defects).toBe("Skadad panel");
	await expect(
		translateClientWeeklyContent(source, "sv", async (_language, texts) =>
			texts.map((item) => ({ ...item, text: "Montera 30 pelare" })),
		),
	).rejects.toThrow();
	const referenced = {
		...emptyClientWeeklyContent(),
		days: ["WR-000101 - Installed 3 columns", "", "", "", "", "", ""],
		deviations: "N-0012 - Cracked surface",
	};
	await expect(
		translateClientWeeklyContent(referenced, "sv", async (_language, texts) =>
			texts.map((item) => ({
				...item,
				text: item.text.replace("WR-000101", "AR-000101"),
			})),
		),
	).rejects.toThrow();
});

it("translates the worker's two deviation fields together while preserving codes, durations and estimates", async () => {
	const source = [
		{ key: "description", text: "Plaisa N-0012, panelis V6007" },
		{ key: "proposedFix", text: "Remonts aptuveni 2 stundas, 125 SEK" },
	];
	const translated = [
		{ key: "description", text: "Spricka N-0012, panel V6007" },
		{ key: "proposedFix", text: "Reparationen tar cirka 2 timmar, 125 SEK" },
	];
	const transport = jest.fn().mockResolvedValue(translated);
	await expect(
		translateDeviationReportTexts("sv", source, transport),
	).resolves.toEqual(translated);
	expect(transport).toHaveBeenCalledTimes(1);
	expect(transport).toHaveBeenCalledWith("sv", source);
	await expect(
		translateClientReportTexts("sv", source, transport),
	).rejects.toThrow();
	expect(transport).toHaveBeenCalledTimes(1);
	transport.mockResolvedValueOnce([
		translated[0],
		{ ...translated[1], text: "1250 SEK" },
	]);
	await expect(
		translateDeviationReportTexts("sv", source, transport),
	).rejects.toThrow();
});

it("renders all six report categories on one A4 page with localized photo source tags in both languages", async () => {
	const source = taggedWeeklySource();
	const jpeg = await sharp({
		create: { width: 800, height: 600, channels: 3, background: "#afc8ca" },
	})
		.jpeg()
		.toBuffer();
	const selected = source.photos.filter((item) =>
		[photoUrl("shared"), photoUrl("attached")].includes(item.url),
	);
	const fetcher = jest
		.spyOn(global, "fetch")
		.mockImplementation(async () => new Response(new Uint8Array(jpeg)));
	const drawText = jest.spyOn(PDFPage.prototype, "drawText");
	try {
		const photos = await loadClientPdfPhotos(selected);
		expect(photos.map((item) => item.sources)).toEqual(
			selected.map((item) => item.sources),
		);
		for (const language of ["en", "sv"] as const) {
			drawText.mockClear();
			const pdf = await PDFDocument.load(
				await buildClientWeeklyPdf({
					projectName: "Barkaby",
					week,
					language,
					content: source.content,
					photos,
				}),
			);
			expect(pdf.getPageCount()).toBe(1);
			expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
			expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89);
			const rendered = drawText.mock.calls.map(([text]) => text).join(" ");
			expect(rendered).toContain(
				language === "en"
					? "Reporting week 51 (2026): 2026-12-14 - 2026-12-20"
					: "Rapportvecka 51 (2026): 2026-12-14 - 2026-12-20",
			);
			expect(pdf.getTitle()).toContain(
				"Barkaby - 2026-W51 - 2026-12-14 - 2026-12-20",
			);
			const sections =
				language === "en"
					? [
							"Completed work",
							"Nonconformities",
							"Additional work",
							"Delays",
							"Defective elements",
							"Design nonconformities",
						]
					: [
							"Utförda arbeten",
							"Avvikelser",
							"ÄTA-arbeten",
							"Förseningar",
							"Defekta element",
							"Projektavvikelser",
						];
			for (const section of sections) expect(rendered).toContain(section);
			expect(rendered).toContain(
				language === "en"
					? "Work · 1.1 · WR-000101"
					: "Arbete · 1.1 · WR-000101",
			);
			expect(rendered).toContain(
				language === "en" ? "Deviation · N-0012" : "Avvikelse · N-0012",
			);
			expect(rendered).toContain(
				language === "en"
					? "Acceptance inspection · PK-0003"
					: "Mottagningskontroll · PK-0003",
			);
			expect(rendered).toContain(
				language === "en" ? "Record WR-000102" : "Post WR-000102",
			);
			expect(rendered).toContain("PK-0003");
		}
		drawText.mockClear();
		await buildClientWeeklyPdf({
			projectName: "Barkaby",
			week,
			language: "en",
			content: {
				...emptyClientWeeklyContent(),
				days: ["Installed columns", "", "", "", "", "", ""],
			},
			photos: [
				photos.find((photo) =>
					photo.sources?.some((item) => item.reference === "WR-000102"),
				) ?? photos[0],
			],
		});
		expect(drawText.mock.calls.map(([text]) => text).join(" ")).toContain(
			"Install columns · First floor",
		);
	} finally {
		fetcher.mockRestore();
		drawText.mockRestore();
	}
});

it("uses the Responses API structured translation contract without transmitting project data", async () => {
	const previousKey = process.env.OPENAI_API_KEY;
	process.env.OPENAI_API_KEY = "synthetic-translation-test";
	const source = {
		...emptyClientWeeklyContent(),
		defects: "Damaged element 3",
	};
	const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(
			JSON.stringify({
				id: "resp_test",
				object: "response",
				status: "completed",
				output: [
					{
						type: "message",
						role: "assistant",
						id: "msg_test",
						status: "completed",
						content: [
							{
								type: "output_text",
								text: JSON.stringify({
									texts: [{ key: "defects", text: "Skadat element 3" }],
								}),
								annotations: [],
							},
						],
					},
				],
			}),
			{ headers: { "Content-Type": "application/json" } },
		),
	);
	try {
		const result = await translateClientWeeklyContent(source, "sv");
		expect(result.content.defects).toEqual("Skadat element 3");
		const request = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
		expect(request).toMatchObject({
			model: "gpt-4.1-mini",
			store: false,
			text: { format: { type: "json_schema", strict: true } },
		});
		expect(JSON.parse(request.input)).toEqual({
			texts: [{ key: "defects", text: "Damaged element 3" }],
		});
	} finally {
		fetchMock.mockRestore();
		if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
		else process.env.OPENAI_API_KEY = previousKey;
	}
});

it("renders exactly one portrait A4 page in both languages and rejects overflowing content", async () => {
	const content = {
		...emptyClientWeeklyContent(),
		days: ["Montera 3 pelare, 12,5 m²", "", "", "", "", "", ""],
		deviations: "Åtgärda skadad yta",
	};
	const jpeg = await sharp({
		create: { width: 800, height: 600, channels: 3, background: "#afc8ca" },
	})
		.jpeg()
		.toBuffer();
	const padded = new Uint8Array(jpeg.length + 8);
	padded.set(jpeg, 8);
	const photos = [
		{ date: week.start, jpeg },
		{ date: week.start, jpeg: padded.subarray(8) },
	];
	for (const language of ["en", "sv"] as const) {
		const pdf = await PDFDocument.load(
			await buildClientWeeklyPdf({
				projectName: "Testa Ābeļi",
				week,
				language,
				content,
				photos,
			}),
		);
		expect(pdf.getPageCount()).toBe(1);
		expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.28);
		expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.89);
	}
	await expect(
		buildClientWeeklyPdf({
			projectName: "Barkaby",
			week,
			language: "en",
			content: {
				...content,
				days: Array.from({ length: 7 }, () =>
					"Work completed in the concrete structure. ".repeat(80),
				),
			},
			photos: [],
		}),
	).rejects.toBeInstanceOf(WeeklyReportOverflowError);
	await expect(
		buildClientWeeklyPdf({
			projectName: "Barkaby",
			week,
			language: "en",
			content: emptyClientWeeklyContent(),
			photos: [
				{
					date: week.start,
					jpeg,
					sources: Array.from({ length: 60 }, (_, index) => ({
						kind: "work",
						date: week.start,
						reference: `WR-${String(index + 1).padStart(6, "0")}`,
						label: "Install columns",
					})),
				},
			],
		}),
	).rejects.toBeInstanceOf(WeeklyReportOverflowError);
});
