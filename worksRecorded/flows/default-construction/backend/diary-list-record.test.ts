import { Prisma } from "@prisma/client";
import {
	getProdevBisMaterialReceiptUrl,
	getProdevBisWorkUrl,
} from "@/lib/site-diary/prodev-bis-work-link";
import { createDefaultConstructionRecordCostCalculator } from "../lib/site-diary-productivity-settings";
import {
	constructionDiaryListSelect,
	mapConstructionDiaryListRecord,
} from "./diary-list-record";

it("carries only the imported cost summary into the rendered journal", () => {
	const record = mapConstructionDiaryListRecord({ id: "diary", WorkersInvolved: 3, TimeInvolved: 8, evalMetadata: { privateSource: "private", beginSalaryAllocation: { kind: "begin-salary-allocation:v1", currency: "EUR", sourceReportId: "report", planSha256: "plan", totalCents: 12345, lines: [{ worker: "private" }] } } });
	expect(createDefaultConstructionRecordCostCalculator({ otherSettings: { beginSalaryAllocation: { costSource: "begin-report", sourceReportId: "report", planSha256: "plan" } } })(record).actualCost).toBe(123.45);
	expect(record).not.toHaveProperty("evalMetadata");
	expect(record.beginSalaryAllocation).not.toHaveProperty("lines");
	expect(record).toMatchObject({ WorkersInvolved: "3", TimeInvolved: "8" });
});

it("keeps FIMA metadata selection on the construction model, not ZTC", () => {
	const fields =
		Prisma.dmmf.datamodel.models
			.find((model) => model.name === "sitediaryrecords")
			?.fields.map((field) => field.name) ?? [];
	expect(
		Object.keys(constructionDiaryListSelect).filter(
			(field) => !fields.includes(field),
		),
	).toEqual([]);
	expect(constructionDiaryListSelect.evalMetadata).toBe(true);
	expect(constructionDiaryListSelect).not.toHaveProperty("pausedAt");
	expect(constructionDiaryListSelect).not.toHaveProperty("pauseIntervals");
});

it("retains FIMA BIS links, review status and materials on construction records", () => {
	const state = {
		version: 7,
		status: "ready_for_approval",
		materials: [{ id: "material", label: "Concrete", unit: "m3", quantity: 2 }],
		history: [],
	};
	const result = mapConstructionDiaryListRecord({
		id: "fima",
		fimaNumber: 42,
		BISId: "123",
		evalMetadata: {
			kuceImport: { bisLinks: [{ id: "123", number: "456" }] },
			fimaCollaboration: state,
		},
	});
	expect(result).toMatchObject({
		fimaNumber: 42,
		fimaBisRecords: [{ id: "123", number: "456" }],
		hasFimaBisReferences: true,
		fimaCollaboration: state,
	});
});

it("keeps normal construction and Limeni records readable without FIMA metadata", () => {
	expect(
		mapConstructionDiaryListRecord({ id: "limeni", Amounts: 0, Photos: [] }),
	).toMatchObject({
		id: "limeni",
		Amounts: "0",
		Photos: [],
		fimaBisRecords: [],
		hasFimaBisReferences: false,
	});
	expect(mapConstructionDiaryListRecord({}).fimaCollaboration).toBeUndefined();
});

it.each(["draft", "rejected"])(
	"keeps split diary rows linked to a %s BIS work record",
	(status) => {
		const prodevBisWorkLink = {
			caseId: "853517",
			recordId: "8061037",
			number: "10",
			status,
			materialDrafts: [
				{
					id: "4a226842-d925-4512-9fd8-4efb9465d615",
					label: "PAROC CGL 150 mm",
				},
			],
		};
		const rows = ["first-day", "second-day"].map((id) =>
			mapConstructionDiaryListRecord({
				id,
				BISId: null,
				evalMetadata: {
					prodevBisWorkLink,
					prodevDailySplit: {
						originalDiaryRecordId: "first-day",
						privateSource: "audit",
					},
				},
			}),
		);
		expect(rows).toHaveLength(2);
		for (const row of rows) {
			expect(row.BISId).toBeNull();
			expect(row.prodevBisReviewGroupId).toBe("first-day");
			expect(row).not.toHaveProperty("prodevDailySplit");
			expect(row.prodevBisWorkLink).toEqual(prodevBisWorkLink);
			expect(getProdevBisWorkUrl(row.prodevBisWorkLink!)).toBe(
				"https://bis.gov.lv/bisp/lv/portal/logbooks/performed_works/8061037/edit",
			);
		}
	},
);

it("passes measured section provenance to the journal without exposing the private audit", () => {
	const result = mapConstructionDiaryListRecord({
		id: "measured",
		evalMetadata: {
			limeniSectionMapping: {
				version: 1,
				recordRef: "R068",
				section: "PA1.1",
				measuredM2: 113.27,
				measurementConfidence: "boundary-review",
				originalRecord: { privateAudit: true },
				sources: [
					{ label: "Original drawing", url: "https://files.example/source.jpg" },
				],
			},
		},
	});
	expect(result.sectionMapping).toMatchObject({
		recordRef: "R068",
		section: "PA1.1",
		measuredM2: 113.27,
		boundaryReview: true,
		sources: [
			{ label: "Original drawing", url: "https://files.example/source.jpg" },
		],
	});
	expect(result.sectionMapping).not.toHaveProperty("originalRecord");
	expect(result).not.toHaveProperty("evalMetadata");
});

it("keeps a material delivery draft linked to Noliktava with a blank quantity", () => {
	const draft = {
		id: "4a226842-d925-4512-9fd8-4efb9465d615",
		label: "PAROC CGL 150 mm",
	};
	expect(
		mapConstructionDiaryListRecord({
			id: "delivery",
			Works: "Materiālu piegāde — PAROC CGL 150 mm (melnraksts)",
			Amounts: null,
			evalMetadata: { prodevMaterialDeliveryDraft: draft },
		}),
	).toMatchObject({
		Amounts: "",
		BISId: null,
		prodevMaterialDeliveryDraft: draft,
	});
});

it.each([
	["16", "8116003"],
	["17", "8116005"],
])(
	"provides a direct BIS link for material receipt Nr. %s (%s)",
	(number, recordId) => {
		const reference = { caseId: "853517", recordId, number };
		const row = mapConstructionDiaryListRecord({
			BISId: null,
			bisStatus: "draft",
			evalMetadata: {
				bisMaterialReceipt: {
					...reference,
					quantityBasis: "calculated_shortfall",
				},
			},
		});

		expect(row.BISId).toBeNull();
		expect(row.bisStatus).toBe("draft");
		expect(row.prodevMaterialDeliveryDraft).toBeUndefined();
		expect(row.prodevBisMaterialReceiptLink).toEqual(reference);
		const href =
			row.prodevBisMaterialReceiptLink &&
			getProdevBisMaterialReceiptUrl(row.prodevBisMaterialReceiptLink);
		expect(href).toBe(
			`https://bis.gov.lv/bisp/lv/portal/logbooks/received_construction_products/${recordId}/edit`,
		);
	},
);
