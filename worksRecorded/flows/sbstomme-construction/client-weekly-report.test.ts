/** @jest-environment node */

import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import {
	contentFingerprint,
	translateClientWeeklyContent,
} from "./client-report-translation";
import { buildClientWeeklySource } from "./client-weekly-data";
import {
	buildClientWeeklyPdf,
	WeeklyReportOverflowError,
} from "./client-weekly-pdf";
import {
	clientWeek,
	clientWeeklyContentSchema,
	clientWeeklySaveSchema,
	emptyClientWeeklyContent,
} from "./client-weekly-report";

const week = clientWeek("2026-12-17");
const day = new Date("2026-12-15T00:00:00Z");
const form = { sbStommeWorkForm: { documentId: "doc", positionId: "p1" } };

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
});
