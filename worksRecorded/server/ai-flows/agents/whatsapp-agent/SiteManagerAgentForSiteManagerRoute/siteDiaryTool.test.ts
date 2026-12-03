const structuredInvokeMock = jest.fn();
const withStructuredOutputMock = jest.fn(
	(schema: { shape?: Record<string, unknown> }) => ({
		invoke: async (...args: unknown[]) => {
			const result = await structuredInvokeMock(...args);
			const payload = result?.parsed ?? result;
			if (schema?.shape?.verdict && Array.isArray(payload?.records)) {
				return {
					parsed: {
						verdict: "accept",
						reason: "Pamatots testa ieraksts",
						badSplitSignals: [],
						repairInstructions: "",
						repairActions: [],
					},
					raw: {},
				};
			}
			return result;
		},
	}),
);
const saveSiteDiaryRecordMock = jest.fn();
const getConfigMock = jest.fn();
const systemPromptMock = jest.fn();
const recordTraceMock = jest.fn();
const getSiteDiaryToolContextMock = jest.fn();
const setSavedConfirmationRecordsMock = jest.fn();
const getBisConnectionStatusMock = jest.fn();
const readBisMaterialRecordsMock = jest.fn();
const readSiteDiaryBisStatusesMock = jest.fn();
const archiveAndReplaceSiteDiaryBatchMock = jest.fn();
const getSiteDiaryCorrectionTargetMock = jest.fn();
const startSiteDiaryCorrectionMock = jest.fn();
const buildSiteDiaryExtractionContextMock = jest.fn();
const mockBuildAiRunContext = jest.fn((args) => {
	const runName = args.runName ?? "SiteDiaryStructuredSave";
	const tags = [
		...(args.parentConfig?.tags ?? []),
		"works-recorded",
		`flow:${args.flow}`,
		...(args.tags ?? []),
	];
	const metadata = {
		...(args.parentConfig?.metadata ?? {}),
		...(args.metadata ?? {}),
	};

	return {
		runName,
		threadId: args.threadId,
		tags,
		metadata,
		runnableConfig: {
			...(args.parentConfig ?? {}),
			configurable: { thread_id: "test-thread" },
			runName,
			tags,
			metadata,
		},
	};
});

jest.mock("@langchain/openai", () => ({
	ChatOpenAI: jest.fn().mockImplementation(() => ({
		withStructuredOutput: withStructuredOutputMock,
	})),
}));

jest.mock("@langchain/langgraph/prebuilt", () => ({
	ToolNode: jest.fn().mockImplementation(() => ({})),
}));

jest.mock("@/server/actions/site-diary-actions", () => ({
	getConfig: getConfigMock,
	saveSiteDiaryRecord: saveSiteDiaryRecordMock,
	archiveAndReplaceSiteDiaryBatch: archiveAndReplaceSiteDiaryBatchMock,
	getSiteDiaryCorrectionTarget: getSiteDiaryCorrectionTargetMock,
	startSiteDiaryCorrection: startSiteDiaryCorrectionMock,
}));

jest.mock(
	"@/flows/default-construction/backend/site-manager-agent/prompts",
	() => ({
		getSiteDiaryExtractorPromptForUser: async (...args: unknown[]) => ({
			systemText: await systemPromptMock(...args),
			manifest: { version: 1, profile: "construction", sections: [] },
		}),
		buildSiteDiaryExtractionPrompt: jest.fn(
			() => "Frozen eval extraction prompt",
		),
	}),
);

jest.mock(
	"@/flows/default-construction/backend/site-manager-agent/structuredSaveTrace",
	() => ({
		recordStructuredSaveTrace: recordTraceMock,
		hasStructuredSaveTraceContext: jest.fn(() => true),
	}),
);

jest.mock(
	"@/flows/default-construction/backend/site-manager-agent/runContext",
	() => ({
		fastPathTraceConfig: jest.fn((metadata) => ({
			metadata,
			tags: [`execution-path:${metadata.executionPath}`],
		})),
		buildSiteManagerWorkflowTraceContext: jest.fn(() => ({
			workflowId: "whatsapp-site-manager:text",
			workflowName: "WhatsApp site-manager text",
			workflowRunLabel: "WhatsApp Text",
			messageType: "text",
			mediaPurpose: "unknown",
			metadata: {
				workflowId: "whatsapp-site-manager:text",
				workflowName: "WhatsApp site-manager text",
				messageType: "text",
				mediaPurpose: "unknown",
			},
			tags: ["workflow:whatsapp-site-manager:text", "message-type:text"],
		})),
		formatSiteManagerWorkflowRunName: jest.fn(
			({ prefix, workflowRunLabel, senderLabel, fallback }) => {
				const base = [prefix, workflowRunLabel].filter(Boolean).join(" - ");
				const label = base || fallback;
				return senderLabel ? `${label} - ${senderLabel}` : label;
			},
		),
		getSiteManagerAgentRunContext: jest.fn(() => ({
			evalRecordMetadata: { evaluationId: "eval-1" },
			traceMetadata: { scenario: "unit-test" },
			traceTags: ["site-diary-test"],
			metrics: {
				executionPath: "legacy-agent",
				fastPathMode: "off",
				timings: {},
				modelCalls: [],
				toolCalls: [],
			},
			senderFirstName: "Anna",
			senderLastName: "Bērziņa",
			senderName: "Anna Bērziņa",
			senderInitials: "AB",
			senderLabel: "Anna Bērziņa",
		})),
		recordSiteManagerModelCall: jest.fn(),
		recordSiteManagerTiming: jest.fn(),
		recordSiteManagerToolCall: jest.fn(),
		getSiteManagerSenderTraceMetadata: jest.fn(() => ({
			senderFirstName: "Anna",
			senderLastName: "Bērziņa",
			senderName: "Anna Bērziņa",
			senderInitials: "AB",
			senderLabel: "Anna Bērziņa",
		})),
		getSiteManagerSenderTraceTags: jest.fn(() => ["sender:Anna Bērziņa"]),
	}),
);

jest.mock(
	"@/flows/default-construction/backend/site-manager-agent/siteDiaryExtractionContext",
	() => ({
		buildSiteDiaryExtractionContext: buildSiteDiaryExtractionContextMock,
	}),
);

jest.mock("./siteDiaryToolContext", () => ({
	getSiteDiaryToolContext: getSiteDiaryToolContextMock,
	getSiteManagerToolContext: getSiteDiaryToolContextMock,
	setSiteManagerSavedConfirmationRecords: setSavedConfirmationRecordsMock,
}));

jest.mock("@/server/ai-flows/agents/bis-support-agent/tools", () => ({
	getBisConnectionStatus: getBisConnectionStatusMock,
	readBisMaterialRecords: readBisMaterialRecordsMock,
	readSiteDiaryBisStatuses: readSiteDiaryBisStatusesMock,
}));

jest.mock("@/server/ai-flows/ai-run-context", () => ({
	buildAiRunContext: mockBuildAiRunContext,
	summarizeForTrace: jest.fn((value) => value),
}));

jest.mock(
	"@/server/ai-flows/agents/whatsapp-agent/whatsappSourceContext",
	() => ({
		getWhatsappSourceContext: jest.fn(() => ({
			originalAudioUrl: null,
			messageId: "wamid.test-correction",
		})),
	}),
);

import { ChatOpenAI } from "@langchain/openai";
import {
	SITE_MANAGER_AI_BUDGET_MS,
	SITE_MANAGER_MODEL_TIMEOUT_MS,
} from "@/flows/default-construction/backend/site-manager-agent/aiDeadline";
import * as modelRequestDiagnostics from "@/flows/default-construction/backend/site-manager-agent/modelRequestDiagnostics";
import { getSiteManagerAgentRunContext } from "@/flows/default-construction/backend/site-manager-agent/runContext";
import {
	bisConnectionStatusTool,
	bisMaterialRecordsTool,
	extractAndSaveSiteDiary,
	normalizeUnknownNumericFields,
	replaceLastSiteDiaryBatchOperation,
	siteDiaryBisStatusesTool,
	siteDiaryToDatabaseTool,
} from "@/flows/default-construction/backend/site-manager-agent/tools";
import { buildDefaultConstructionDiaryConfig } from "@/flows/default-construction/lib/diary-config";
import { oceltScenarioCases } from "@/test/ai-evals/ocelt-scenario-cases";

const toolInput = {
	question: "poured 12.5 m3 concrete",
	date: "08-06-2026",
};

const trustedContext = {
	siteId: "site-1",
	userId: "user-1",
	originalUserComment: "Manager Name : poured concrete",
};

type TestToolSchema = {
	shape: Record<string, { description?: string }>;
	safeParse(value: unknown): { success: boolean };
	parse(value: unknown): unknown;
};

const siteConfig = {
	Location: {
		Type: "textInput",
		DisplayName: "Area",
	},
	Works: {
		Type: "dropdown",
		DisplayName: "Activity",
		DropDownOptions: { concrete: "Concrete pour", walls: "Wall construction" },
	},
	Amounts: {
		Type: "float",
		DisplayName: "Quantity",
	},
	Units: {
		Type: "dropdown",
		DisplayName: "Mrv",
		DropDownOptions: {
			m3: "m3",
			hour: "hour",
			pcs: "pcs",
		},
	},
	WorkersInvolved: {
		Type: "float",
		DisplayName: "Workers",
		customSettings: { integer: true },
	},
	TimeInvolved: {
		Type: "float",
		DisplayName: "Hours",
	},
};

function targetedRepairFixture(records: Array<Record<string, unknown>>) {
	return (messages: Array<{ content: unknown }>) => {
		const request = JSON.parse(String(messages[1].content));
		const anchor = String(request.referenceDate);
		const parts = anchor.match(/^(\d{2})-(\d{2})-(\d{4})$/);
		const date = parts
			? [parts[3], parts[2], parts[1]].join("-")
			: anchor.slice(0, 10);
		return {
			changes: [],
			additions: [],
			unresolvedRowIds: [],
			reason: "Izlabotas norādītās rindas",
			replacements: [
				{
					rowIds: request.targets.map(
						(target: { rowId: string }) => target.rowId,
					),
					rows: records.map((record) => ({
						workCandidateId:
							request.candidates.find(
								(candidate: { work: string }) =>
									candidate.work === record.Activity,
							)?.id ?? "missing-work",
						Date: date,
						Location: record.Area ?? null,
						Comments: record.Comments ?? "",
						Amounts: record.Quantity ?? null,
						Units: record.Mrv ?? null,
						WorkersInvolved: record.Workers ?? null,
						TimeInvolved: record.Hours ?? null,
						calculationEvidence: null,
						sourceSpans: [request.targets[0].source],
					})),
				},
			],
		};
	};
}

const originalStructuredClone = globalThis.structuredClone;
beforeAll(() => {
	globalThis.structuredClone ??= <T>(value: T): T =>
		JSON.parse(JSON.stringify(value)) as T;
});
afterAll(() => {
	globalThis.structuredClone = originalStructuredClone;
});

describe("save_to_database site diary tool", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		structuredInvokeMock.mockReset();
		saveSiteDiaryRecordMock.mockReset();
		getConfigMock.mockResolvedValue(siteConfig);
		systemPromptMock.mockResolvedValue("Extract site diary records");
		getSiteDiaryToolContextMock.mockReturnValue(trustedContext);
		buildSiteDiaryExtractionContextMock.mockResolvedValue({
			text: "Trusted site diary extraction context for site-1",
			metadata: {
				recentRecordCount: 0,
				schemaOptionCount: 0,
				truncated: false,
			},
		});
	});

	it("restores only a uniquely supported missing quantity unit", () => {
		expect(
			normalizeUnknownNumericFields(
				{ Works: "Grunts izvešana", Amounts: 110, Units: null },
				"Izvesta grunts 110 kubi.",
			),
		).toMatchObject({ Amounts: 110, Units: "m3" });
		expect(
			normalizeUnknownNumericFields(
				{ Works: "Darbs", Amounts: 110, Units: null },
				"Iebūvēti 110 metri un izvesti 110 kubi.",
			),
		).toMatchObject({ Units: null });
		expect(
			normalizeUnknownNumericFields(
				{ Works: "Caurule", Amounts: 220, Units: null },
				"Iebūvēta OD 220 mm caurule.",
			),
		).toMatchObject({ Amounts: null, Units: null });
	});

	it.each([
		["PE100 OD63x3,8 caurule 35.60m.", 35.6, "m", "m"],
		["PP D200 caurule 31,50 m", 31.5, null, "m"],
		["Aizbērta tranšeja 90,450 m3", 90.45, "m3", "m3"],
		["Caurule 35.61 m", 35.6, "m", null],
		["Caurule 35.60 m", 60, "m", null],
		["Caurules diametrs 35.60 mm", 35.6, "m", null],
	] as const)(
		"validates the full amount and unit for %s",
		(source, amount, inputUnit, expectedUnit) => {
			expect(normalizeUnknownNumericFields(
				{ Works: "Caurule", Amounts: amount, Units: inputUnit },
				source,
			)).toMatchObject({
				Amounts: expectedUnit === null ? null : amount,
				Units: expectedUnit,
			});
		},
	);

	it.each([
		["02.12.26 PE100 OD63x3,8 caurule 35.60m", "02-12-2026", 35.6, false],
		["01.12.2026 PP daudzslāņu kanalizācijas caurule D200, 31,50 m", "01-12-2026", 31.5, true],
	] as const)(
		"saves the quantity in the original message through the diary pipeline: %s",
		async (question, requestedDate, amount, needsRepair) => {
			getConfigMock.mockResolvedValue({
				...siteConfig,
				Works: { ...siteConfig.Works, DropDownOptions: { pipe: "Caurules izbūve" } },
				Units: { ...siteConfig.Units, DropDownOptions: { m: "m" } },
			});
			const approved = {
				verdict: "accept",
				reason: "Apjoms atbilst avotam",
				badSplitSignals: [],
				repairActions: [],
				repairInstructions: "",
				expectedRecordCount: 1,
			};
			structuredInvokeMock.mockResolvedValueOnce({
				records: [{ Activity: "Caurules izbūve", Quantity: needsRepair ? null : amount, Mrv: "m" }],
			});
			if (needsRepair) {
				structuredInvokeMock
					.mockResolvedValueOnce({
						parsed: {
							...approved,
							verdict: "needs_model_repair",
							reason: "Trūkst avotā norādītā apjoma",
							repairInstructions: "Aizpildīt Amounts.",
							modelRepairTargets: [
								{ rowIndex: 0, fields: ["Amounts"], allowStructuralChanges: false },
							],
						},
					})
					.mockResolvedValueOnce({
						changes: [{
							rowId: "row-1", field: "Amounts", value: amount,
							sourceSpans: [question], calculationEvidence: null,
						}],
						unresolvedRowIds: [],
					});
			}
			structuredInvokeMock.mockResolvedValueOnce({ parsed: approved });
			saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

			const result = await extractAndSaveSiteDiary({ question, requestedDate });

			expect(result).toMatchObject({ ok: true, count: 1 });
			expect(result.savedAsNote).not.toBe(true);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(needsRepair ? 4 : 2);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toMatchObject({
				Works: "Caurules izbūve",
				Amounts: amount,
				Units: "m",
			});
		},
	);

	it("retains a verified calculated volume through normalization", () => {
		const source =
			"Iebūvēta caurule 22 metri. Tranšejas rakšana, pozīcija 2.2.11, 3,33 kubikmetri uz tekošo metru.";
		const row = {
			Works: "2.11 Tranšejas rakšana",
			Amounts: 73.26,
			Units: null,
			calculationEvidence: {
				lengthQuote: "Iebūvēta caurule 22 metri.",
				rateQuote:
					"Tranšejas rakšana, pozīcija 2.2.11, 3,33 kubikmetri uz tekošo metru.",
			},
		};
		expect(normalizeUnknownNumericFields(row, source)).toMatchObject({
			Amounts: 73.26,
			Units: "m3",
		});
		expect(
			normalizeUnknownNumericFields(
				{ ...row, calculationEvidence: null },
				source,
			),
		).toMatchObject({ Amounts: null, Units: null });
	});

	it.each([false, true])(
		"rounds the final quantity after source validation with read-only mode %s",
		async (readOnly) => {
			structuredInvokeMock
				.mockResolvedValueOnce({
					records: [
						{
							Activity: "Concrete pour",
							Quantity: 10.075,
							Mrv: "m3",
							Hours: 1.2345,
						},
					],
				})
				.mockResolvedValueOnce({
					parsed: {
						verdict: "accept",
						reason: "Avots pamato skaitļus",
						badSplitSignals: [],
						repairActions: [],
						repairInstructions: "",
						expectedRecordCount: 1,
					},
				});
			saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });
			const result = await extractAndSaveSiteDiary({
				question: "Iebetonēti 10,075 m3 betona, strādāja 1,2345 stundas.",
				persist: !readOnly,
				validateBeforeReturning: true,
			});
			expect(result.ok).toBe(true);
			expect(result.rows?.[0]).toMatchObject({
				Amounts: 10.08,
				TimeInvolved: 1.2345,
			});
			expect(
				String(structuredInvokeMock.mock.calls[1][0][1].content),
			).toContain("Amounts: 10.075");
			if (readOnly) expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
			else
				expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toMatchObject({
					Amounts: 10.08,
					TimeInvolved: 1.2345,
				});
		},
	);

	it("rounds accepted work quantities when partially recovering a report", async () => {
		const source = "Iebetonēti 12,345 m3 betona. Veikti citi neskaidri darbi.";
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Date: { Type: "datePicker" },
			Comments: { Type: "textInput" },
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					notes: "Piezīmes",
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Date: "2026-11-12",
						Activity: "Concrete pour",
						Quantity: 12.345,
						Mrv: "m3",
					},
					{
						Date: "2026-11-12",
						Activity: "Piezīmes",
						Comments: "Veikti citi neskaidri darbi.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "unsafe",
					reason: "Otrais darbs jāprecizē",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "",
					expectedRecordCount: 2,
					coverageComplete: true,
					rowReviews: [
						{
							rowIndex: 0,
							status: "accept",
							reason: "Pamatots",
							sourceText: "Iebetonēti 12,345 m3 betona.",
						},
						{
							rowIndex: 1,
							status: "needs_review",
							reason: "Neskaidrs darbs",
							sourceText: "Veikti citi neskaidri darbi.",
						},
					],
				},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 2 });
		const result = await extractAndSaveSiteDiary({ question: source });
		expect(result).toMatchObject({ ok: true, hasReviewNotes: true });
		expect(
			saveSiteDiaryRecordMock.mock.calls[0][0].rows.map(
				(row: Record<string, unknown>) => row.Amounts,
			),
		).toEqual([12.35, null]);
	});

	it("persists accepted targeted amount repairs instead of falling back for the Ocelt per-metre wording", async () => {
		const scenario = oceltScenarioCases[0];
		const lengthQuote = "22,09 metri";
		const rateQuotes = [
			"Šim pašam posmam veikta tranšejas rakšana, pozīcija 2.11, ar apjomu 3,33 kubikmetri grunts uz katru iebūvēto caurules metru.",
			"Papildus ap cauruli izveidots smilts apbērums, pozīcija 2.13, patērējot 0,3 kubikmetrus smilts uz katru šī paša posma metru.",
		];
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Date: { Type: "datePicker" },
			Comments: { Type: "textInput" },
			Works: {
				...siteConfig.Works,
				DropDownOptions: Object.fromEntries([
					...scenario.expectedRecords.map((row) => [row.work, row.work]),
					["notes", "Piezīmes"],
				]),
			},
			Units: { ...siteConfig.Units, DropDownOptions: { m: "m", m3: "m3" } },
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: scenario.expectedRecords.map((row, index) => ({
					Date: "2026-11-12",
					Activity: row.work,
					Quantity: index === 0 ? 22.09 : null,
					Mrv: row.unit,
					Comments: "Avotā norādītais darbs.",
				})),
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason: "Aprēķinātie apjomi nav aizpildīti",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "Aizpildi tikai abu zemesdarbu apjomus.",
					expectedRecordCount: 3,
					coverageComplete: true,
					rowReviews: scenario.expectedRecords.map((_, index) => ({
						rowIndex: index,
						status: index === 0 ? "accept" : "needs_review",
						reason: "Avota fakti",
						sourceText:
							index === 0 ? scenario.sourceText : rateQuotes[index - 1],
						sourceSpans:
							index === 0
								? [scenario.sourceText]
								: [lengthQuote, rateQuotes[index - 1]],
					})),
					modelRepairTargets: [
						{ rowIndex: 1, fields: ["Amounts"], allowStructuralChanges: false },
						{ rowIndex: 2, fields: ["Amounts"], allowStructuralChanges: false },
					],
				},
			})
			.mockResolvedValueOnce({
				changes: rateQuotes.map((rateQuote, index) => ({
					rowId: `row-${index + 2}`,
					field: "Amounts",
					value: [73.5597, 6.627][index],
					sourceSpans: [lengthQuote, rateQuote],
					calculationEvidence: { lengthQuote, rateQuote },
				})),
				replacements: [],
				additions: [],
				unresolvedRowIds: [],
				reason: "Aprēķinātie apjomi aizpildīti.",
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Labojumi ir pamatoti",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "",
					expectedRecordCount: 3,
				},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 3,
			recordIds: ["pipe", "excavation", "bedding"],
		});
		const result = await extractAndSaveSiteDiary({
			question: scenario.sourceText,
			requestedDate: "18-11-2026",
		});
		expect(result).toMatchObject({ ok: true, count: 3 });
		expect(result.savedAsNote).not.toBe(true);
		expect(structuredInvokeMock).toHaveBeenCalledTimes(4);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		const saved = saveSiteDiaryRecordMock.mock.calls[0][0].rows;
		expect(saved.map((row: Record<string, unknown>) => row.Amounts)).toEqual([
			22.09, 73.56, 6.63,
		]);
		expect(String(structuredInvokeMock.mock.calls[3][0][1].content)).toContain(
			"Amounts: 73.5597",
		);
		expect(saved.map((row: Record<string, unknown>) => row.Works)).toEqual(
			scenario.expectedRecords.map((row) => row.work),
		);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					appliedRepair: true,
					repairVerdict: "accept",
				}),
			}),
		);
	});

	it.each([1, null])(
		"persists the spoken one-hour delivery interval when the extractor returns Hours=%s",
		async (extractedHours) => {
			const source =
				"No pulksten diviem līdz pulksten trijiem braucu uz starpstacijai pakaļ materiāliem uz Stipro.";
			getConfigMock.mockResolvedValue({
				...siteConfig,
				Date: { Type: "datePicker" },
				Comments: { Type: "textInput" },
				Works: {
					...siteConfig.Works,
					DropDownOptions: { delivery: "Materiālu piegāde", notes: "Piezīmes" },
				},
			});
			structuredInvokeMock.mockResolvedValueOnce({
				records: [
					{
						Date: "2026-11-24",
						Activity: "Materiālu piegāde",
						Comments: source,
						Hours: extractedHours,
						Workers: null,
						Quantity: null,
						Mrv: null,
					},
				],
			});
			const accepted = {
				parsed: {
					verdict: "accept",
					reason: "Intervāls pamato vienu stundu.",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "",
					expectedRecordCount: 1,
				},
			};
			if (extractedHours === null) {
				structuredInvokeMock
					.mockResolvedValueOnce({
						parsed: {
							...accepted.parsed,
							verdict: "needs_model_repair",
							repairInstructions:
								"Iestati TimeInvolved=1; citus laukus nemaini.",
							coverageComplete: true,
							modelRepairTargets: [
								{
									rowIndex: 0,
									fields: ["TimeInvolved"],
									allowStructuralChanges: false,
								},
							],
							rowReviews: [
								{
									rowIndex: 0,
									status: "needs_review",
									reason: "Trūkst vienas stundas.",
									sourceText: source,
									sourceSpans: [source],
								},
							],
						},
					})
					.mockResolvedValueOnce({
						changes: [
							{
								rowId: "row-1",
								field: "TimeInvolved",
								value: 1,
								sourceSpans: [source],
								calculationEvidence: null,
							},
						],
						replacements: [],
						additions: [],
						unresolvedRowIds: [],
						reason: "Saglabāta intervāla stunda.",
					});
			}
			structuredInvokeMock.mockResolvedValueOnce(accepted);
			saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });
			const result = await extractAndSaveSiteDiary({
				question: source,
				requestedDate: "24-11-2026",
			});
			expect(result.ok).toBe(true);
			expect(result.savedAsNote).not.toBe(true);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
				expect.objectContaining({
					Works: "Materiālu piegāde",
					TimeInvolved: 1,
					WorkersInvolved: null,
					Amounts: null,
					Units: null,
					Comments: source,
				}),
			]);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(
				extractedHours === null ? 4 : 2,
			);
			if (extractedHours === null) {
				expect(recordTraceMock).toHaveBeenCalledWith(
					expect.objectContaining({
						checker: expect.objectContaining({
							appliedRepair: true,
							repairVerdict: "accept",
						}),
					}),
				);
			}
		},
	);

	it("preserves two accepted works after repair fails while merging two unresolved rows", async () => {
		const good = ["Iebetonēti 12 m3 betona.", "Samontētas 3 sienas."];
		const unclear =
			"Veikti citi neskaidri darbi. Šiem darbiem nepareiza pozīcija 2.4.";
		const originalMessage = [...good, unclear].join(" ");
		getSiteDiaryToolContextMock.mockReturnValue({
			...trustedContext,
			originalMessage,
		});
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Date: { Type: "textInput", DisplayName: "Date" },
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					notes: "Piezīmes",
				},
			},
		});
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({
				records: [
					{
						Date: "2026-11-17",
						Activity: "Concrete pour",
						Quantity: 12,
						Mrv: "m3",
					},
					{
						Date: "2026-11-17",
						Activity: "Wall construction",
						Quantity: 3,
						Mrv: "pcs",
					},
					{ Date: "2026-11-17", Activity: "Piezīmes", Comments: unclear },
					{ Date: "2026-11-17", Activity: "Piezīmes", Comments: unclear },
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason: "Apvienot pēdējās divas rindas",
					repairInstructions: "Apvieno trešo un ceturto rindu",
					repairActions: [],
					badSplitSignals: [],
					coverageComplete: true,
					expectedRecordCount: 3,
					rowReviews: [...good, unclear, unclear].map(
						(sourceText, rowIndex) => ({
							rowIndex,
							sourceText,
							status: rowIndex < 2 ? "accept" : "needs_review",
							reason: "Avota pārbaude",
						}),
					),
					modelRepairTargets: [2, 3].map((rowIndex) => ({
						rowIndex,
						fields: ["Comments"],
						allowStructuralChanges: true,
					})),
				},
			})
			.mockRejectedValueOnce(new SyntaxError("Incomplete repair JSON"));
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 3,
			recordIds: ["a", "b", "c"],
		});
		const result = await extractAndSaveSiteDiary({
			question: originalMessage,
			requestedDate: "2026-11-17",
		});
		expect(result).toMatchObject({ ok: true, count: 3, hasReviewNotes: true });
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		const saved = saveSiteDiaryRecordMock.mock.calls[0][0];
		expect(saved.rows).toHaveLength(3);
		expect(saved.rows[0]).toMatchObject({
			Works: "Concrete pour",
			Amounts: 12,
		});
		expect(saved.rows[1]).toMatchObject({
			Works: "Wall construction",
			Amounts: 3,
		});
		expect(saved.rows[2]).toMatchObject({
			Works: "Piezīmes",
			Comments: `Jāpārbauda.\n${unclear}`,
		});
	});

	it("saves accepted work rows and a separately marked unresolved row", async () => {
		const originalMessage =
			"Iebetonēti 12 m3 betona. Samontētas 3 sienas. Veikti citi neskaidri darbi.";
		getSiteDiaryToolContextMock.mockReturnValue({
			...trustedContext,
			originalMessage,
		});
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Date: { Type: "textInput", DisplayName: "Date" },
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					notes: "Piezīmes",
				},
			},
		});
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({
				action: "save_new_report",
				language: "lv",
				records: [
					{
						Date: "2026-11-17",
						Activity: "Concrete pour",
						Quantity: 12,
						Mrv: "m3",
					},
					{
						Date: "2026-11-17",
						Activity: "Wall construction",
						Quantity: 3,
						Mrv: "pcs",
					},
					{
						Date: "2026-11-17",
						Activity: "Piezīmes",
						Comments: "Veikti citi neskaidri darbi.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "unsafe",
					reason: "Pēdējais darbs jāprecizē",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "",
					expectedRecordCount: 3,
					coverageComplete: true,
					rowReviews: [
						{
							rowIndex: 0,
							status: "accept",
							reason: "Pamatots",
							sourceText: "Iebetonēti 12 m3 betona.",
						},
						{
							rowIndex: 1,
							status: "accept",
							reason: "Pamatots",
							sourceText: "Samontētas 3 sienas.",
						},
						{
							rowIndex: 2,
							status: "needs_review",
							reason: "Jāprecizē darbs",
							sourceText: "Veikti citi neskaidri darbi.",
						},
					],
				},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 3,
			recordIds: ["a", "b", "c"],
		});
		const result = await extractAndSaveSiteDiary({
			question: originalMessage,
			requestedDate: "2026-11-17",
		});
		expect(result).toMatchObject({ ok: true, count: 3 });
		expect(result.content).toContain(
			"Daļa darbu saglabāta piezīmēs. Lūdzu, pārbaudiet.",
		);
		expect(result.hasReviewNotes).toBe(true);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
			expect.objectContaining({
				sourceMessageId: "wamid.test-correction",
				rows: [
					expect.objectContaining({
						Works: "Concrete pour",
						Amounts: 12,
						Units: "m3",
					}),
					expect.objectContaining({
						Works: "Wall construction",
						Amounts: 3,
						Units: "pcs",
					}),
					expect.objectContaining({
						Works: "Piezīmes",
						Comments: "Jāpārbauda.\nVeikti citi neskaidri darbi.",
						Amounts: null,
						Units: null,
					}),
				],
				rowQuality: [
					{ status: "accepted", reason: "Pamatots" },
					{ status: "accepted", reason: "Pamatots" },
					{ status: "needs_review", reason: "Jāprecizē darbs" },
				],
			}),
		);
	});

	it.each(
		[
			{
				siteId: "roof-project",
				field: "RoofTask",
				work: "Jumta siltumizolācijas ieklāšana",
				unit: "m2",
				source: "Ieklāta jumta siltumizolācija 45 m2.",
				amount: 45,
			},
			{
				siteId: "pipe-project",
				field: "PipeTask",
				work: "Lietusūdens caurules montāža",
				unit: "m",
				source: "Samontēta lietusūdens caurule 22 metri.",
				amount: 22,
			},
		].flatMap((project) =>
			["accepted", "timeout"].map((outcome) => ({ ...project, outcome })),
		),
	)(
		"uses the selected project's schema and scope for $siteId with $outcome",
		async (project) => {
			const config = buildDefaultConstructionDiaryConfig({
				siteDiaryRecordsMap: {
					...siteConfig,
					Works: {
						Type: "dropdown",
						DisplayName: project.field,
						DropDownOptions: { projectWork: project.work },
					},
					Units: {
						Type: "dropdown",
						DisplayName: "Mrv",
						DropDownOptions: { ownUnit: project.unit },
					},
				},
			});
			getConfigMock.mockResolvedValue(config);
			getSiteDiaryToolContextMock.mockReturnValue({
				...trustedContext,
				siteId: project.siteId,
				originalMessage: project.source,
			});
			structuredInvokeMock.mockReset();
			if (project.outcome === "timeout") {
				const error = new Error("provider timeout");
				error.name = "APIConnectionTimeoutError";
				structuredInvokeMock.mockRejectedValueOnce(error);
			} else {
				structuredInvokeMock
					.mockResolvedValueOnce({
						records: [
							{
								[project.field]: project.work,
								Quantity: project.amount,
								Mrv: project.unit,
							},
						],
					})
					.mockResolvedValueOnce({
						parsed: {
							verdict: "accept",
							reason: "Pamatots",
							repairActions: [],
							repairInstructions: "",
							badSplitSignals: [],
							expectedRecordCount: 1,
							coverageComplete: true,
							rowReviews: [
								{
									rowIndex: 0,
									status: "accept",
									reason: "Pamatots",
									sourceText: project.source,
								},
							],
						},
					});
			}
			saveSiteDiaryRecordMock.mockResolvedValue({
				ok: true,
				count: 1,
				recordIds: ["saved"],
			});
			const result = await extractAndSaveSiteDiary({
				question: project.source,
				requestedDate: "2026-11-17",
			});
			expect(result.ok).toBe(true);
			expect(result.savedAsNote === true).toBe(project.outcome === "timeout");
			expect(getConfigMock).toHaveBeenCalledWith(project.siteId);
			expect(
				Object.values(config.Works.DropDownOptions as Record<string, string>),
			).toContain("Piezīmes");
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
				expect.objectContaining({
					siteId: project.siteId,
					userId: trustedContext.userId,
					rows: [
						expect.objectContaining(
							project.outcome === "timeout"
								? {
										Works: "Piezīmes",
										Comments: project.source,
										Amounts: null,
										Units: null,
									}
								: {
										Works: project.work,
										Amounts: project.amount,
										Units: project.unit,
									},
						),
					],
				}),
			);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(
				project.outcome === "timeout" ? 1 : 2,
			);
		},
	);

	const frozenContext = () => ({
		config: siteConfig,
		language: "lv" as const,
		extractionContext: {
			text: "Frozen project units: Concrete pour → m3",
			metadata: {
				recentRecordCount: 0,
				hasExplicitContextReference: false,
				schemaOptionCount: 2,
				truncated: false,
			},
		},
	});

	it("rejects frozen context for normal runs and for any run that permits persistence", async () => {
		const args = {
			question: "Betonēšana 12,5 m3",
			evaluationContext: frozenContext(),
			persist: false,
		};
		await expect(extractAndSaveSiteDiary(args)).rejects.toThrow(
			"read-only eval run",
		);
		const hook = jest.mocked(getSiteManagerAgentRunContext);
		const implementation = hook.getMockImplementation();
		const context = hook();
		if (!context) throw new Error("Missing mock run context");
		hook.mockReturnValue({ ...context, evalRecordMetadata: { isEval: true } });
		try {
			await expect(
				extractAndSaveSiteDiary({ ...args, persist: true }),
			).rejects.toThrow("read-only eval run");
		} finally {
			if (implementation) hook.mockImplementation(implementation);
		}
		expect(getConfigMock).not.toHaveBeenCalled();
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("runs the actual extractor and checker with frozen data without database reads or writes", async () => {
		const hook = jest.mocked(getSiteManagerAgentRunContext);
		const implementation = hook.getMockImplementation();
		const context = hook();
		if (!context) throw new Error("Missing mock run context");
		hook.mockReturnValue({ ...context, evalRecordMetadata: { isEval: true } });
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({
				records: [{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" }],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Pamatots",
					repairActions: [],
					repairInstructions: "",
					badSplitSignals: [],
					expectedRecordCount: 1,
				},
			});
		try {
			const result = await extractAndSaveSiteDiary({
				question: "Betonēšana 12,5 m3",
				persist: false,
				validateBeforeReturning: true,
				evaluationContext: {
					...frozenContext(),
					model: "gpt-6.1-sol",
					reasoningEffort: "high",
					useResponsesApi: true,
				},
			});
			expect(result).toMatchObject({ ok: true, count: 1 });
			expect(ChatOpenAI).toHaveBeenCalledWith(
				expect.objectContaining({
					model: "gpt-6.1-sol",
					reasoning: { effort: "high" },
					modelKwargs: { reasoning: { effort: "high" } },
					useResponsesApi: true,
				}),
			);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
			expect(getConfigMock).not.toHaveBeenCalled();
			expect(systemPromptMock).not.toHaveBeenCalled();
			expect(buildSiteDiaryExtractionContextMock).not.toHaveBeenCalled();
			expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
		} finally {
			if (implementation) hook.mockImplementation(implementation);
		}
	});

	it.each(["accept", "needs_model_repair"])(
		"captures the full frozen checker repair path ending in %s",
		async (verdict) => {
			const steps: Record<string, unknown>[] = [];
			const hook = jest.mocked(getSiteManagerAgentRunContext);
			const implementation = hook.getMockImplementation();
			const context = hook();
			if (!context) throw new Error("Missing mock run context");
			hook.mockReturnValue({
				...context,
				evalRecordMetadata: { isEval: true },
			});
			structuredInvokeMock
				.mockReset()
				.mockResolvedValueOnce({
					records: [
						{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" },
						{ Activity: "Wall construction" },
					],
				})
				.mockResolvedValueOnce({
					parsed: {
						verdict: "needs_model_repair",
						reason: "Viena darbība",
						repairActions: [],
						repairInstructions: "Saglabā tikai vienu betonēšanas darbu.",
						badSplitSignals: [],
						expectedRecordCount: 1,
					},
				})
				.mockImplementationOnce(
					targetedRepairFixture([
						{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" },
					]),
				)
				.mockResolvedValueOnce({
					parsed: {
						verdict,
						reason: "Pamatots",
						repairActions: [],
						repairInstructions: "",
						badSplitSignals: [],
						expectedRecordCount: 1,
					},
				});
			try {
				const result = await extractAndSaveSiteDiary({
					question: "Betonēšana 12,5 m3",
					persist: false,
					validateBeforeReturning: true,
					evaluationContext: {
						...frozenContext(),
						onStep: (step) => steps.push(step),
					},
				});
				expect(result.ok).toBe(true);
				expect(result.savedAsNote === true).toBe(verdict !== "accept");
				expect(steps.map((step) => step.phase)).toEqual([
					"extraction_prompt",
					"extraction",
					"normalization",
					"checker",
					"repair",
					"normalization",
					"checker",
					...(verdict === "accept" ? [] : ["failure", "note_fallback"]),
				]);
				expect(
					steps.filter((step) => step.phase === "checker")[1],
				).toMatchObject({ repair: true, result: { verdict } });
				expect(structuredInvokeMock).toHaveBeenCalledTimes(4);
				const repairCheckerMessages = structuredInvokeMock.mock.calls[3][0];
				expect(String(repairCheckerMessages[1].content)).toContain(
					"Previous checker review",
				);
				expect(String(repairCheckerMessages[1].content)).toContain(
					"Saglabā tikai vienu betonēšanas darbu.",
				);
				expect(String(repairCheckerMessages[1].content)).toContain(
					"Relevant configured work catalog for repair",
				);
				expect(getConfigMock).not.toHaveBeenCalled();
				expect(buildSiteDiaryExtractionContextMock).not.toHaveBeenCalled();
				expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
			} finally {
				if (implementation) hook.mockImplementation(implementation);
			}
		},
	);

	it.each(["extraction", "checker", "repair"])(
		"prepares a read-only fallback note when eval %s times out",
		async (stage) => {
			const hook = jest.mocked(getSiteManagerAgentRunContext);
			const implementation = hook.getMockImplementation();
			const context = hook();
			if (!context) throw new Error("Missing mock run context");
			hook.mockReturnValue({
				...context,
				evalRecordMetadata: { isEval: true },
			});
			const source = "Betonēšana 12,5 m3";
			const steps: Record<string, unknown>[] = [];
			const error = new Error("provider timeout");
			error.name = "APIConnectionTimeoutError";
			structuredInvokeMock.mockReset();
			if (stage !== "extraction")
				structuredInvokeMock.mockResolvedValueOnce({
					records: [{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" }],
				});
			if (stage === "repair")
				structuredInvokeMock.mockResolvedValueOnce({
					parsed: {
						verdict: "needs_model_repair",
						reason: "Jāprecizē komentārs",
						repairActions: [],
						repairInstructions: "Precizē komentāru, saglabājot apjomu.",
						expectedRecordCount: 1,
						badSplitSignals: [],
					},
				});
			structuredInvokeMock.mockRejectedValueOnce(error);
			try {
				const result = await extractAndSaveSiteDiary({
					question: source,
					requestedDate: "13-11-2026",
					persist: false,
					validateBeforeReturning: true,
					evaluationContext: {
						...frozenContext(),
						onStep: (step) => steps.push(step),
					},
				});
				expect(result).toMatchObject({
					ok: true,
					count: 1,
					savedAsNote: true,
					rows: [
						{
							Works: "Piezīmes",
							Comments: source,
							Amounts: null,
							Units: null,
							TimeInvolved: null,
							WorkersInvolved: null,
						},
					],
				});
				expect(steps.at(-1)).toMatchObject({
					phase: "note_fallback",
					persisted: false,
				});
				expect(structuredInvokeMock).toHaveBeenCalledTimes(
					stage === "extraction" ? 1 : stage === "checker" ? 2 : 3,
				);
				expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
				expect(getConfigMock).not.toHaveBeenCalled();
				expect(buildSiteDiaryExtractionContextMock).not.toHaveBeenCalled();
			} finally {
				if (implementation) hook.mockImplementation(implementation);
			}
		},
	);

	it("regresses trace 01a0aada: contradictory checker saves one original note without inferred hours", async () => {
		const originalMessage = "strādājam no 7.00 - 18.00";
		getSiteDiaryToolContextMock.mockReturnValue({
			...trustedContext,
			originalMessage,
		});
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({
				action: "save_new_report",
				language: "lv",
				records: [
					{
						Activity: "Piezīmes",
						Hours: 11,
						Comments: "Worked from 07:00 to 18:00.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Viena piezīmju rinda un 11 stundas ir pamatotas.",
					repairActions: [],
					repairInstructions: "",
					badSplitSignals: [],
					expectedRecordCount: 1,
				},
			});
		saveSiteDiaryRecordMock.mockImplementationOnce(async ({ rows }) => ({
			ok: true,
			count: 1,
			recordIds: ["fallback-note"],
			records: rows,
		}));
		const runnableConfig = { metadata: {}, tags: [] as string[] };
		const result = await extractAndSaveSiteDiary({
			question: "paraphrased model text",
			requestedDate: "16-09-2026",
			allowFallback: true,
			runnableConfig,
		});
		expect(result).toMatchObject({
			ok: true,
			count: 1,
			savedAsNote: true,
			language: "lv",
		});
		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: trustedContext.userId,
				siteId: trustedContext.siteId,
				originalUserComment: trustedContext.originalUserComment,
				sourceMessageId: "wamid.test-correction",
				rows: [
					{
						Date: "2026-09-16T00:00:00.000Z",
						Works: "Piezīmes",
						Comments: originalMessage,
						Amounts: null,
						Units: null,
						Location: null,
						WorkersInvolved: null,
						TimeInvolved: null,
					},
				],
			}),
		);
		expect(structuredInvokeMock.mock.calls[0][1].metadata).toMatchObject({
			siteDiaryNoteFallback: true,
			siteDiaryNoteFallbackSaved: true,
			siteDiaryNoteFallbackRecordIds: "fallback-note",
		});
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				noteFallbackReason: expect.stringContaining(
					"repairable without actions",
				),
				persistedRecords: result.records,
			}),
		);
		expect(setSavedConfirmationRecordsMock).toHaveBeenLastCalledWith(
			result.records,
		);
	});

	it("regresses trace 01a0c4ca: a stalled extraction saves one note and ignores late output", async () => {
		jest.useFakeTimers();
		try {
			const question =
				"Assemble cellplast forms and assemble membrane - casting ettap2";
			let resolveModel!: (value: unknown) => void;
			structuredInvokeMock.mockReset().mockImplementationOnce(
				() =>
					new Promise((resolve) => {
						resolveModel = resolve;
					}),
			);
			saveSiteDiaryRecordMock.mockImplementationOnce(async ({ rows }) => ({
				ok: true,
				count: 1,
				records: rows,
				recordIds: ["timeout-note"],
			}));
			const resultPromise = extractAndSaveSiteDiary({
				question,
				allowFallback: true,
				requestedDate: "21-09-2026",
			});
			const assertion = expect(resultPromise).resolves.toMatchObject({
				ok: true,
				savedAsNote: true,
				count: 1,
			});
			await jest.advanceTimersByTimeAsync(SITE_MANAGER_MODEL_TIMEOUT_MS);
			await assertion;
			const result = await resultPromise;
			expect(result).toMatchObject({ ok: true, savedAsNote: true, count: 1 });
			expect(structuredInvokeMock.mock.calls[0][1].signal.aborted).toBe(true);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
				expect.objectContaining({
					sourceMessageId: "wamid.test-correction",
					rows: [
						expect.objectContaining({
							Works: "Piezīmes",
							Comments: question,
							Amounts: null,
							Units: null,
							TimeInvolved: null,
						}),
					],
				}),
			);
			resolveModel({ records: [{ Activity: "Concrete pour", Quantity: 99 }] });
			await jest.advanceTimersByTimeAsync(1);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(1);
		} finally {
			jest.useRealTimers();
		}
	});

	it("shares 180 seconds across extraction, checking and a stalled repair before saving one note", async () => {
		jest.useFakeTimers();
		try {
			const question = "Šodien betonēšana 12,5 m3.";
			const delayed = (value: unknown) =>
				new Promise((resolve) => setTimeout(() => resolve(value), 15_000));
			let resolveRepair!: (value: unknown) => void;
			structuredInvokeMock
				.mockReset()
				.mockImplementationOnce(() =>
					delayed({
						action: "save_new_report",
						language: "lv",
						records: [
							{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" },
							{ Activity: "Wall construction" },
						],
					}),
				)
				.mockImplementationOnce(() =>
					delayed({
						parsed: {
							verdict: "needs_model_repair",
							reason: "Pievienots nepamatots otrais darbs.",
							repairActions: [],
							repairInstructions: "Saglabā tikai betonēšanu 12,5 m3.",
							badSplitSignals: [],
							expectedRecordCount: 1,
						},
					}),
				)
				.mockImplementationOnce(
					() =>
						new Promise((resolve) => {
							resolveRepair = resolve;
						}),
				);
			saveSiteDiaryRecordMock.mockImplementationOnce(async ({ rows }) => ({
				ok: true,
				count: 1,
				records: rows,
				recordIds: ["repair-timeout-note"],
			}));
			const resultPromise = extractAndSaveSiteDiary({
				question,
				allowFallback: true,
			});
			await jest.advanceTimersByTimeAsync(SITE_MANAGER_AI_BUDGET_MS - 1);
			expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
			expect(structuredInvokeMock).toHaveBeenCalledTimes(3);
			await jest.advanceTimersByTimeAsync(1);
			await expect(resultPromise).resolves.toMatchObject({
				ok: true,
				savedAsNote: true,
			});
			expect(structuredInvokeMock.mock.calls[2][1].signal.aborted).toBe(true);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
				expect.objectContaining({
					Works: "Piezīmes",
					Comments: question,
					Amounts: null,
					Units: null,
				}),
			]);
			resolveRepair({
				records: [{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" }],
			});
			await jest.advanceTimersByTimeAsync(1);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(3);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		} finally {
			jest.useRealTimers();
		}
	});

	it.each(["question", "correction", "reply", "shadow"])(
		"does not retry AI or save a note after a timeout for %s",
		async (kind) => {
			const error = new Error("provider timeout");
			error.name = "APIConnectionTimeoutError";
			structuredInvokeMock.mockReset().mockRejectedValueOnce(error);
			await expect(
				extractAndSaveSiteDiary({
					question:
						kind === "question"
							? "Vai darbi pabeigti?"
							: kind === "correction"
								? "Izmaini iepriekšējo ierakstu"
								: "Šodien betonēšana.",
					allowFallback: true,
					persist: kind !== "shadow",
					intentContext: {
						hasReplyContext: kind === "reply",
						hasPendingCorrection: false,
					},
				}),
			).rejects.toThrow("Site manager AI processing deadline exceeded");
			expect(structuredInvokeMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
		},
	);

	it("propagates timeout recovery failure without retrying persistence", async () => {
		const error = new Error("provider timeout");
		error.name = "APIConnectionTimeoutError";
		structuredInvokeMock.mockReset().mockRejectedValueOnce(error);
		saveSiteDiaryRecordMock.mockResolvedValueOnce({
			ok: false,
			message: "database unavailable",
		});
		await expect(
			extractAndSaveSiteDiary({
				question: "Šodien betonēšana.",
				allowFallback: true,
			}),
		).rejects.toThrow("Site manager AI processing deadline exceeded");
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
	});

	it("saves the original note when the checker times out", async () => {
		const error = new Error("provider timeout");
		error.name = "APIConnectionTimeoutError";
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({
				action: "save_new_report",
				records: [{ Activity: "Concrete pour", Quantity: 999 }],
			})
			.mockRejectedValueOnce(error);
		saveSiteDiaryRecordMock.mockResolvedValueOnce({
			ok: true,
			count: 1,
			records: [],
			recordIds: ["note-1"],
		});
		await expect(
			extractAndSaveSiteDiary({
				question: "Šodien betonēšana.",
				allowFallback: true,
			}),
		).resolves.toMatchObject({ ok: true, savedAsNote: true });
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toMatchObject({
			Works: "Piezīmes",
			Comments: "Šodien betonēšana.",
			Amounts: null,
		});
	});

	it.each(["extraction", "checker", "empty"])(
		"preserves the original report when %s fails",
		async (stage) => {
			structuredInvokeMock.mockReset();
			if (stage === "extraction")
				structuredInvokeMock.mockRejectedValueOnce(
					new Error("model unavailable"),
				);
			if (stage === "empty")
				structuredInvokeMock.mockResolvedValueOnce({
					action: "save_new_report",
					records: [],
				});
			if (stage === "checker")
				structuredInvokeMock
					.mockResolvedValueOnce({
						action: "save_new_report",
						records: [{ Activity: "Concrete pour", Quantity: 999 }],
					})
					.mockRejectedValueOnce(new Error("checker unavailable"));
			saveSiteDiaryRecordMock.mockResolvedValueOnce({
				ok: true,
				count: 1,
				records: [],
				recordIds: ["note-1"],
			});
			const result = await extractAndSaveSiteDiary({
				question: "Šodien betonēšana.",
				allowFallback: true,
				requestedDate: "16-09-2026",
			});
			expect(result).toMatchObject({ ok: true, savedAsNote: true });
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
				expect.objectContaining({
					Works: "Piezīmes",
					Comments: "Šodien betonēšana.",
					Amounts: null,
					TimeInvolved: null,
				}),
			]);
		},
	);

	it.each(["question", "correction", "reply", "pending", "shadow"])(
		"does not persist an extraction-error note for %s",
		async (kind) => {
			structuredInvokeMock
				.mockReset()
				.mockRejectedValueOnce(new Error("model unavailable"));
			const result = await extractAndSaveSiteDiary({
				question:
					kind === "question"
						? "Vai darbi pabeigti?"
						: kind === "correction"
							? "Izmaini iepriekšējo ierakstu"
							: "Šodien betonēšana.",
				allowFallback: true,
				persist: kind !== "shadow",
				intentContext: {
					hasReplyContext: kind === "reply",
					hasPendingCorrection: kind === "pending",
				},
			});
			expect(result.ok).toBe(false);
			expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
		},
	);

	it.each(["throw", "rejected", "duplicate"])(
		"does not report note success or retry persistence after %s",
		async (mode) => {
			structuredInvokeMock
				.mockReset()
				.mockResolvedValueOnce({ records: [{ Activity: "Concrete pour" }] })
				.mockResolvedValueOnce({
					parsed: { verdict: "unsafe", reason: "Uncertain", repairActions: [] },
				});
			if (mode === "throw")
				saveSiteDiaryRecordMock.mockRejectedValueOnce(
					new Error("database unavailable"),
				);
			else
				saveSiteDiaryRecordMock.mockResolvedValueOnce({
					ok: false,
					message:
						mode === "duplicate"
							? "Unique constraint failed: sourceMessageId"
							: "database unavailable",
				});
			const result = await extractAndSaveSiteDiary({
				question: "Šodien betonēšana.",
			});
			expect(result).toMatchObject({ ok: false, count: 0 });
			expect(result.savedAsNote).not.toBe(true);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			expect(result.content).not.toMatch(
				/database unavailable|Unique constraint|Uncertain/,
			);
		},
	);

	it.each([false, true])(
		"retries an incomplete HTTP 200 extraction at most once and persists once, repeated failure %s",
		async (repeatedFailure) => {
			const originalFactory =
				modelRequestDiagnostics.createModelRequestDiagnostics;
			const factory = jest
				.spyOn(modelRequestDiagnostics, "createModelRequestDiagnostics")
				.mockImplementationOnce((args) => {
					const diagnostics = originalFactory(args);
					return {
						...diagnostics,
						snapshot: () => ({
							...diagnostics.snapshot(),
							httpStatus: 200,
							phase: "body_received",
							errorName: "SyntaxError",
						}),
					};
				});
			structuredInvokeMock
				.mockReset()
				.mockRejectedValueOnce(new SyntaxError("Unexpected end of JSON input"));
			if (repeatedFailure)
				structuredInvokeMock.mockRejectedValueOnce(
					new SyntaxError("Unexpected end of JSON input"),
				);
			else
				structuredInvokeMock.mockResolvedValue({
					action: "save_new_report",
					correctionMode: "not_applicable",
					language: "lv",
					intentReason: "Paveikta darba atskaite",
					intentConfidence: 1,
					records: [{ Activity: "Concrete pour", Quantity: 12.5, Mrv: "m3" }],
				});
			saveSiteDiaryRecordMock.mockImplementation(async ({ rows }) => ({
				ok: true,
				count: rows.length,
				records: rows,
				recordIds: ["retry-result"],
			}));
			try {
				const result = await extractAndSaveSiteDiary({
					question: "Šodien ielieti 12,5 m3 betona.",
					allowFallback: true,
				});
				expect(result).toMatchObject({ ok: true, count: 1 });
				expect(result.savedAsNote === true).toBe(repeatedFailure);
				expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
				expect(structuredInvokeMock).toHaveBeenCalledTimes(
					repeatedFailure ? 2 : 3,
				);
				expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0].Works).toBe(
					repeatedFailure ? "Piezīmes" : "Concrete pour",
				);
			} finally {
				factory.mockRestore();
			}
		},
	);

	it("does not attempt a fallback after a normal database write fails", async () => {
		structuredInvokeMock
			.mockReset()
			.mockResolvedValueOnce({ records: [{ Activity: "Concrete pour" }] })
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Pamatots ieraksts",
					badSplitSignals: [],
					repairInstructions: "",
				},
			});
		saveSiteDiaryRecordMock.mockRejectedValueOnce(
			new Error("database unavailable"),
		);
		const result = await extractAndSaveSiteDiary({
			question: "Šodien betonēšana.",
		});
		expect(result.ok).toBe(false);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0].Works).toBe(
			"Concrete pour",
		);
	});

	it("does not fallback when trusted configuration cannot be loaded", async () => {
		getConfigMock.mockRejectedValueOnce(new Error("access denied"));
		await expect(
			extractAndSaveSiteDiary({ question: "Šodien betonēšana." }),
		).rejects.toThrow("access denied");
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("exposes only extraction fields and keeps date optional", () => {
		expect(siteDiaryToDatabaseTool.name).toBe("save_to_database");

		const schema = siteDiaryToDatabaseTool.schema as TestToolSchema;
		expect(Object.keys(schema.shape)).toEqual(["question", "date"]);
		expect(schema.shape.date.description).toContain(
			"Omit it when no date was specified",
		);
		expect(schema.safeParse({}).success).toBe(false);
		expect(schema.safeParse({ question: "save" }).success).toBe(true);
		expect(schema.safeParse(toolInput).success).toBe(true);
		expect(
			schema.parse({
				question: "save",
				userId: "attacker-user",
				siteId: "attacker-site",
				originalUserComment: "forged source",
			}),
		).toEqual({ question: "save" });
	});

	it("ignores model-supplied identity fields and uses trusted app context", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [{ Area: "Building A", Activity: "Concrete pour", Quantity: 1 }],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			...toolInput,
			userId: "attacker-user",
			siteId: "attacker-site",
			originalUserComment: "forged source",
		} as Parameters<typeof siteDiaryToDatabaseTool.invoke>[0]);

		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
			expect.objectContaining({
				userId: "user-1",
				siteId: "site-1",
				originalUserComment: "Manager Name : poured concrete",
			}),
		);
	});

	it("extracts the question, maps real config fields, and saves with trusted context", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Building A",
					Activity: "Concrete pour",
					Quantity: 12.5,
					Mrv: "m3",
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
			records: [
				{
					id: "record-1",
					Date: new Date("2026-06-08T00:00:00.000Z"),
					Location: "Building A",
					Works: "Concrete pour",
					Comments: "Concrete poured",
					Amounts: 12.5,
					Units: "m3",
					WorkersInvolved: 2,
					TimeInvolved: 4,
				},
			],
			normalizedInsertRows: [{ Location: "Building A" }],
		});

		const result = await siteDiaryToDatabaseTool.invoke(toolInput);

		const [messages, runnableConfig] = structuredInvokeMock.mock.calls[0];
		expect(messages[0].content).toContain("Atsauces datums: 08-06-2026");
		expect(messages[0].content).not.toContain(trustedContext.siteId);
		expect(messages[2].content).toBe(toolInput.question);
		expect(messages[2].content).not.toContain(
			trustedContext.originalUserComment,
		);
		expect(runnableConfig).toEqual(
			expect.objectContaining({
				configurable: { thread_id: "test-thread" },
				runName: "Structured Save - WhatsApp Text - Anna Bērziņa",
				tags: expect.arrayContaining([
					"sender:Anna Bērziņa",
					"workflow:whatsapp-site-manager:text",
					"site-diary-test",
				]),
				metadata: expect.objectContaining({
					fastPathOutcome: "save",
					workflowId: "whatsapp-site-manager:text",
					workflowName: "WhatsApp site-manager text",
					messageType: "text",
					mediaPurpose: "unknown",
					senderFirstName: "Anna",
					senderLastName: "Bērziņa",
					senderName: "Anna Bērziņa",
					senderInitials: "AB",
					senderLabel: "Anna Bērziņa",
				}),
			}),
		);
		expect(mockBuildAiRunContext).toHaveBeenCalledWith(
			expect.objectContaining({
				runName: "Structured Save - WhatsApp Text - Anna Bērziņa",
				metadata: expect.objectContaining({
					workflowId: "whatsapp-site-manager:text",
					senderFirstName: "Anna",
					senderLastName: "Bērziņa",
					senderName: "Anna Bērziņa",
					senderInitials: "AB",
					senderLabel: "Anna Bērziņa",
				}),
				tags: expect.arrayContaining(["sender:Anna Bērziņa"]),
			}),
		);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith({
			rows: [
				{
					Location: "Building A",
					Works: "Concrete pour",
					Amounts: 12.5,
					Units: "m3",
				},
			],
			userId: "user-1",
			siteId: "site-1",
			originalUserComment: "Manager Name : poured concrete",
			evalMetadata: { evaluationId: "eval-1" },
		});
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				rawRecords: [
					{
						Area: "Building A",
						Activity: "Concrete pour",
						Quantity: 12.5,
						Mrv: "m3",
					},
				],
				mappedRows: [
					{
						Location: "Building A",
						Works: "Concrete pour",
						Amounts: 12.5,
						Units: "m3",
					},
				],
			}),
		);
		expect(result).toBe(
			"Saved 1 site diary record(s) successfully. Record IDs: record-1.",
		);
		expect(setSavedConfirmationRecordsMock).toHaveBeenLastCalledWith([
			{
				Date: new Date("2026-06-08T00:00:00.000Z"),
				Location: "Building A",
				Works: "Concrete pour",
				Comments: "Concrete poured",
				Units: "m3",
				Amounts: 12.5,
				WorkersInvolved: 2,
				TimeInvolved: 4,
			},
		]);
	});

	it.each([
		["No records to insert", "No records to insert"],
		["Database unavailable", "Database unavailable"],
	])(
		"returns a clear failure when persistence reports %s",
		async (message, expected) => {
			structuredInvokeMock.mockResolvedValue({
				records: [{ Area: null, Activity: null, Quantity: null }],
			});
			saveSiteDiaryRecordMock.mockResolvedValue({ ok: false, message });

			const result = await siteDiaryToDatabaseTool.invoke(toolInput);

			expect(result).toBe(
				`Failed to save site diary entry. Reason: ${expected}`,
			);
			expect(result).not.toContain("successfully");
		},
	);

	it("uses the extracted record count when persistence omits count", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{ Area: "Building A", Activity: "Concrete pour", Quantity: 12.5 },
				{ Area: "Building B", Activity: "Concrete pour", Quantity: 7 },
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			recordIds: ["record-1", "record-2"],
		});

		const result = await siteDiaryToDatabaseTool.invoke(toolInput);

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toHaveLength(2);
		expect(result).toBe(
			"Saved 2 site diary record(s) successfully. Record IDs: record-1, record-2.",
		);
	});

	it("runs the checker before saving a one-row extraction", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "2. stāvs",
						Activity: "Concrete pour",
						Quantity: null,
						Hours: 4,
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "One supported job.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 1,
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Šodien betonēšana 2. stāvā, 4h.",
			requestedDate: "18-08-2026",
		});

		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		const [, extractionConfig] = structuredInvokeMock.mock.calls[0];
		const [checkerMessages] = structuredInvokeMock.mock.calls[1];
		expect(checkerMessages[0].content).toContain(
			"strict construction site diary extraction checker",
		);
		expect(checkerMessages[1].content).toContain("Trusted extraction context");
		expect(checkerMessages[1].content).toContain(
			"Trusted site diary extraction context for site-1",
		);
		expect(checkerMessages[1].content).toContain("Record 1");
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
			expect.objectContaining({
				rows: [
					expect.objectContaining({
						Location: "2. stāvs",
						Works: "Concrete pour",
						TimeInvolved: 4,
					}),
				],
			}),
		);
		expect(extractionConfig).toEqual(
			expect.objectContaining({
				tags: expect.arrayContaining(["site-diary-checker:accept"]),
				metadata: expect.objectContaining({
					siteDiaryCheckerRan: true,
					siteDiaryCheckerVerdict: "accept",
					siteDiaryCheckerAppliedRepair: false,
					siteDiaryCheckerSucceeded: true,
					siteDiaryCheckerPersistedAfterRepair: false,
				}),
			}),
		);
	});

	it("repairs only the seventh row, preserving six accepted rows and project speech mappings", async () => {
		const work = "1.1 Ūdensvada OD63 montāža";
		const clauses = Array.from(
			{ length: 6 },
			(_, index) => `Iebetonēti ${index + 1} m3 betona.`,
		);
		const pipeSource = "Iebūvēta zilā truba viens, 22 metri.";
		const source = [...clauses, pipeSource].join(" ");
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Comments: { Type: "textInput" },
			Date: { Type: "datePicker" },
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					water: work,
					notes: "Piezīmes",
				},
			},
			otherSettings: {
				defaultConstructionWorkAliases: {
					entries: [{ alias: "zilā truba viens", work }],
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					...clauses.map((Comments, index) => ({
						Activity: "Concrete pour",
						Comments,
						Quantity: index + 1,
						Mrv: "m3",
						Date: "2026-11-18",
					})),
					{
						Activity: "Piezīmes",
						Comments: pipeSource,
						Quantity: 22,
						Mrv: "m",
						Date: "2026-11-18",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason: "Pēdējai rindai jāmaina kategorija",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "Maini tikai septītās rindas darbu.",
					expectedRecordCount: 7,
					coverageComplete: true,
					rowReviews: [...clauses, pipeSource].map((sourceText, rowIndex) => ({
						rowIndex,
						status: rowIndex === 6 ? "needs_review" : "accept",
						sourceText,
						reason: "Pārbaudīts",
					})),
					modelRepairTargets: [
						{ rowIndex: 6, fields: ["Works"], allowStructuralChanges: false },
					],
				},
			})
			.mockImplementationOnce((messages) => {
				const request = JSON.parse(String(messages[1].content));
				expect(
					request.targets.map((target: { rowId: string }) => target.rowId),
				).toEqual(["row-7"]);
				return {
					changes: [
						{
							rowId: "row-7",
							field: "Works",
							value: request.candidates.find(
								(candidate: { work: string }) => candidate.work === work,
							).id,
							sourceSpans: [pipeSource],
							calculationEvidence: null,
						},
					],
					replacements: [],
					additions: [],
					unresolvedRowIds: [],
					reason: "Mainīta kategorija",
				};
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Visas rindas ir pamatotas",
					badSplitSignals: [],
					repairActions: [],
					repairInstructions: "",
					expectedRecordCount: 7,
				},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 7,
			recordIds: Array.from({ length: 7 }, (_, i) => `record-${i}`),
		});
		const result = await extractAndSaveSiteDiary({
			question: source,
			requestedDate: "18-11-2026",
		});
		expect(result.ok).toBe(true);
		expect(structuredInvokeMock).toHaveBeenCalledTimes(4);
		expect(getConfigMock).toHaveBeenCalledTimes(1);
		expect(buildSiteDiaryExtractionContextMock).toHaveBeenCalledTimes(1);
		const trace = recordTraceMock.mock.calls[0][0];
		const original = trace.stages.find(
			(stage: { phase: string; repair: boolean }) =>
				stage.phase === "normalization" && !stage.repair,
		).rows;
		const saved = saveSiteDiaryRecordMock.mock.calls[0][0].rows;
		expect(saved.slice(0, 6)).toEqual(original.slice(0, 6));
		expect(saved[6]).toEqual({ ...original[6], Works: work });
		expect(String(structuredInvokeMock.mock.calls[0][0][1].content)).toContain(
			"Configured project speech mappings",
		);
		expect(String(structuredInvokeMock.mock.calls[1][0][1].content)).toContain(
			"speechAliases",
		);
	});

	it("preserves NoSorting source notes without invoking targeted restructuring", async () => {
		const source = "Šodien iebūvētas durvis un nokrāsotas sienas.";
		getConfigMock.mockResolvedValue({
			...siteConfig,
			AIpromptToUse: { Client: "NoSorting" },
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{ Activity: "Concrete pour" },
					{ Activity: "Wall construction" },
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason: "Jāsaglabā sākotnējā piezīme",
					badSplitSignals: [],
					repairInstructions: "Apvieno rindas",
					expectedRecordCount: 1,
				},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["note-1"],
		});
		const result = await extractAndSaveSiteDiary({ question: source });
		expect(result).toMatchObject({ ok: true, savedAsNote: true });
		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Piezīmes",
				Comments: source,
				Amounts: null,
				Units: null,
			}),
		]);
	});

	it("repairs a one-row under-split extraction before saving", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					...Object.fromEntries(
						["Door installation", "Wall painting"].map((work) => [work, work]),
					),
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "1. un 2. stāvs",
						Activity: "Concrete pour",
						Comments:
							"1. stāvā uzstādītas durvis 2h un 2. stāvā nokrāsotas sienas 3h.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "retry",
					reason: "Two distinct source-backed jobs were merged into one row.",
					badSplitSignals: ["under-split"],
					repairInstructions:
						"Split into two rows: one for 1. stāva durvju uzstādīšana with 2h, and one for 2. stāva sienu krāsošana with 3h.",
					expectedRecordCount: 2,
				},
				raw: {},
			})
			.mockImplementationOnce(
				targetedRepairFixture([
					{
						Area: "1. stāvs",
						Activity: "Door installation",
						Hours: 2,
					},
					{
						Area: "2. stāvs",
						Activity: "Wall painting",
						Hours: 3,
					},
				]),
			)
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Repair split the two supported jobs.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 2,
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 2,
			recordIds: ["record-1", "record-2"],
		});

		await extractAndSaveSiteDiary({
			question:
				"Šodien 1. stāvā uzstādītas durvis, 2h un 2. stāvā nokrāsotas sienas, 3h.",
			requestedDate: "18-08-2026",
		});

		const [, extractionConfig] = structuredInvokeMock.mock.calls[0];
		const [repairMessages] = structuredInvokeMock.mock.calls[2];
		expect(repairMessages[0].content).toContain(
			"jau apstiprinātās rindas ir nemaināmas",
		);
		expect(repairMessages[1].content).toContain("Split into two rows");
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Location: "1. stāvs",
				Works: "Door installation",
				TimeInvolved: 2,
			}),
			expect.objectContaining({
				Location: "2. stāvs",
				Works: "Wall painting",
				TimeInvolved: 3,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "retry",
					expectedRecordCount: 2,
					appliedRepair: true,
					repairVerdict: "accept",
				}),
			}),
		);
		expect(extractionConfig).toEqual(
			expect.objectContaining({
				tags: expect.arrayContaining([
					"site-diary-checker:retry",
					"site-diary-checker:repair-applied",
					"site-diary-checker:repair-accepted",
				]),
				metadata: expect.objectContaining({
					siteDiaryCheckerRan: true,
					siteDiaryCheckerVerdict: "retry",
					siteDiaryCheckerAppliedRepair: true,
					siteDiaryCheckerRepairVerdict: "accept",
					siteDiaryCheckerSucceeded: true,
					siteDiaryCheckerPersistedAfterRepair: true,
				}),
			}),
		);
	});

	it("repairs merged material delivery and backfill rows before saving", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					...Object.fromEntries(
						["Material delivery", "Backfilling"].map((work) => [work, work]),
					),
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Activity: "Backfilling",
						Area: "Project",
						Quantity: 140,
						Mrv: "m3",
						Hours: 10,
						Workers: 5,
						Comments:
							"Objektā ievesta smilts 160 m3 un iestrādāti 140 m3; 10 h strādāja ekskavatora operators, 2 būvstrādnieki, brigadieris un būvdarbu vadītāja palīgs.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "retry",
					reason:
						"Material delivery and backfilling have separate source-backed quantities.",
					badSplitSignals: ["merged delivery and placed work"],
					repairInstructions:
						"Split into two rows: Material delivery for ievesta smilts 160 m3 with no workers/hours, and Backfilling for iestrādāti 140 m3 with 5 workers and 10 hours.",
					expectedRecordCount: 2,
				},
				raw: {},
			})
			.mockImplementationOnce(
				targetedRepairFixture([
					{
						Activity: "Material delivery",
						Area: "Project",
						Quantity: 160,
						Mrv: "m3",
						Hours: null,
						Workers: null,
						Comments: "Ievesta smilts 160 m3.",
					},
					{
						Activity: "Backfilling",
						Area: "Project",
						Quantity: 140,
						Mrv: "m3",
						Hours: 10,
						Workers: 5,
						Comments:
							"Iestrādāti 140 m3 smilts. Strādāja 10h ekskavatora operators, 2 būvstrādnieki, brigadieris un būvdarbu vadītāja palīgs.",
					},
				]),
			)
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Delivery and backfill are split with supported quantities.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 2,
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 2,
			recordIds: ["record-delivery", "record-backfill"],
		});

		await extractAndSaveSiteDiary({
			question:
				"Šodien ievesta smilts 160m3, iestrādāti 140m3. Strādāja pa 10h ekskavators ar operātoru, 2 būvstrādnieki, brigadieris un būvdarbu vad. Palīgs",
			requestedDate: "25-08-2026",
		});

		const [repairMessages] = structuredInvokeMock.mock.calls[2];
		expect(repairMessages[0].content).toContain(
			"jau apstiprinātās rindas ir nemaināmas",
		);
		expect(repairMessages[1].content).toContain("Material delivery");
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Material delivery",
				Amounts: 160,
				Units: "m3",
				WorkersInvolved: null,
				TimeInvolved: null,
			}),
			expect.objectContaining({
				Works: "Backfilling",
				Amounts: 140,
				Units: "m3",
				WorkersInvolved: 5,
				TimeInvolved: 10,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "retry",
					expectedRecordCount: 2,
					appliedRepair: true,
					repairVerdict: "accept",
				}),
			}),
		);
	});

	it("applies simple checker field repair before saving", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Activity: "Material delivery",
						Quantity: 180,
						Mrv: "m3",
						Hours: 10,
						Workers: 5,
					},
					{
						Activity: "Sand installation",
						Quantity: 120,
						Mrv: "m3",
						Hours: 10,
						Workers: 5,
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "retry",
					reason: "Delivery row has unsupported copied work labor.",
					badSplitSignals: ["unsupported delivery labor"],
					repairInstructions:
						"Keep 2 rows, but remove WorkersInvolved and TimeInvolved=10 from the delivery row.",
					expectedRecordCount: 2,
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 2,
			recordIds: ["record-1", "record-2"],
		});

		await extractAndSaveSiteDiary({
			question:
				"Šodien ievesta smilts 180m3, iestrādāti 120m3. Strādāja pa 10h ekskavators ar operātoru, 2 būvstrādnieki, brigadieris un būvdarbu vad. Palīgs.",
			requestedDate: "18-08-2026",
		});

		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Material delivery",
				Amounts: 180,
				Units: "m3",
				WorkersInvolved: null,
				TimeInvolved: null,
			}),
			expect.objectContaining({
				Works: "Sand installation",
				Amounts: 120,
				Units: "m3",
				TimeInvolved: 10,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "retry",
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason:
						"Applied deterministic checker field repair: cleared unsupported delivery workers/time.",
				}),
			}),
		);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[1]).toEqual(
			expect.objectContaining({
				WorkersInvolved: 5,
				TimeInvolved: 10,
			}),
		);
	});

	it("applies structured checker field repairs without model repair", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Concrete pour",
						Quantity: 20,
						Mrv: "m3",
						Hours: 10,
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Hours are not supported by the source.",
					badSplitSignals: [],
					repairInstructions: "Set TimeInvolved to null.",
					expectedRecordCount: 1,
					repairActions: [
						{
							rowIndex: 0,
							field: "TimeInvolved",
							operation: "set_null",
							reason: "No source-backed hours.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Šodien betonēšana 20 m3.",
			requestedDate: "18-08-2026",
		});

		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Concrete pour",
				Amounts: 20,
				Units: "m3",
				TimeInvolved: null,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "repairable",
					repairActions: [expect.objectContaining({ field: "TimeInvolved" })],
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason: "Applied 1 structured checker field repair action(s).",
				}),
			}),
		);
	});

	it("passes first extraction amounts and units into the checker", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Concrete pour",
						Quantity: 45,
						Mrv: "m2",
						Comments: "Ieklats OSB 22 mm.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Completed scope quantity is source-backed.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 1,
					repairActions: [],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "OSB 22 mm, ieklāti 45 m2.",
			requestedDate: "18-08-2026",
		});

		const [checkerMessages] = structuredInvokeMock.mock.calls[1];
		const checkerHumanMessage = String(checkerMessages[1].content);
		expect(checkerHumanMessage).toContain("Original WhatsApp message");
		expect(checkerHumanMessage).toContain("OSB 22 mm, ieklāti 45 m2.");
		expect(checkerHumanMessage).toContain("Amounts: 45");
		expect(checkerHumanMessage).toContain("Units: m2");
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: 45,
				Units: "m2",
			}),
		]);
	});

	it("saves an implicit completed-object count as pieces", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					walls: "Sienu izbūve",
				},
			},
			Units: {
				...siteConfig.Units,
				DropDownOptions: {
					...siteConfig.Units.DropDownOptions,
					pcs: "pcs",
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Activity: "Sienu izbūve",
						Quantity: 10,
						Mrv: "pcs",
						Hours: -1,
						Comments: "Samontētas 10 sienas.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Explicit completed-object count.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 1,
					repairActions: [],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Šodien samontējam 10 sienas",
			requestedDate: "01-09-2026",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: 10,
				Units: "pcs",
				TimeInvolved: null,
			}),
		]);
	});

	it.each([
		["divus", false],
		["2", true],
	])(
		"clears only the unsupported location for a report with %s pipes",
		async (quantity, numericQuantity) => {
			const question = `Papildus darbs. Uzstādām ${quantity} ventilācijas caurules 600 mm diametrā, kāļu pāļu pagarināšanai. Stundas sekos.`;
			getConfigMock.mockResolvedValue({
				...siteConfig,
				Location: {
					Type: "dropdown",
					DisplayName: "Area",
					DropDownOptions: { foundations: "Pamati" },
				},
				Works: {
					Type: "dropdown",
					DisplayName: "Activity",
					DropDownOptions: { additional: "Papildu darbi" },
				},
				Comments: { Type: "textInput", DisplayName: "Comments" },
				Units: {
					Type: "dropdown",
					DisplayName: "Mrv",
					DropDownOptions: { pieces: "gab" },
				},
			});
			buildSiteDiaryExtractionContextMock.mockResolvedValue({
				text: "CurrentMessageHasExplicitContextReference: false\nLocation options: Pamati\nReference item 1: Location: Pamati",
				metadata: {
					recentRecordCount: 1,
					hasExplicitContextReference: false,
					schemaOptionCount: 1,
					truncated: false,
				},
			});
			structuredInvokeMock
				.mockResolvedValueOnce({
					records: [
						{
							Area: "Pamati",
							Activity: "Papildu darbi",
							Quantity: 2,
							Mrv: "gab",
							Workers: null,
							Hours: null,
							Comments: question,
						},
					],
				})
				.mockResolvedValueOnce({
					parsed: {
						verdict: "repairable",
						reason: "Lokācija nav norādīta pašreizējā ziņā.",
						badSplitSignals: [],
						repairInstructions:
							"Atstāt lokāciju tukšu un saglabāt vienu ierakstu.",
						expectedRecordCount: 1,
						repairActions: [
							{
								rowIndex: 0,
								field: "Location",
								operation: "set_null",
								reason: "Nepamatota lokācija.",
							},
						],
					},
					raw: {},
				});
			saveSiteDiaryRecordMock.mockResolvedValue({
				ok: true,
				count: 1,
				recordIds: ["record-1"],
			});

			await expect(
				extractAndSaveSiteDiary({ question, requestedDate: "15-09-2026" }),
			).resolves.toMatchObject({ ok: true, count: 1 });
			expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
			expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
			const rows = saveSiteDiaryRecordMock.mock.calls[0][0].rows;
			expect(rows).toEqual([
				expect.objectContaining({
					Location: null,
					Works: "Papildu darbi",
					WorkersInvolved: null,
					TimeInvolved: null,
					Comments: question,
				}),
			]);
			if (numericQuantity)
				expect(rows[0]).toMatchObject({ Amounts: 2, Units: "gab" });
			expect(recordTraceMock).toHaveBeenCalledWith(
				expect.objectContaining({
					checker: expect.objectContaining({
						appliedRepair: true,
						repairVerdict: "accept",
					}),
				}),
			);
		},
	);

	it.each(["accept", "unsafe"])(
		"preserves explicitly stated locations and respects the %s verdict",
		async (verdict) => {
			structuredInvokeMock
				.mockResolvedValueOnce({
					records: [
						{
							Area: "Pamati",
							Activity: "Concrete pour",
							Quantity: 2,
							Mrv: "m3",
						},
					],
				})
				.mockResolvedValueOnce({
					parsed: {
						verdict,
						reason: "Pārbaudes rezultāts.",
						badSplitSignals: [],
						repairInstructions: "",
						expectedRecordCount: 1,
						repairActions: [],
					},
					raw: {},
				});
			saveSiteDiaryRecordMock.mockResolvedValue({
				ok: true,
				count: 1,
				recordIds: ["record-1"],
			});

			const result = await extractAndSaveSiteDiary({
				question: "Pamati: iebetonēti 2 m3 betona.",
				requestedDate: "15-09-2026",
			});
			if (verdict === "unsafe") {
				expect(result).toMatchObject({ ok: true, count: 1, savedAsNote: true });
				expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
					expect.objectContaining({
						Works: "Piezīmes",
						Location: null,
						Amounts: null,
						Units: null,
						Comments: "Pamati: iebetonēti 2 m3 betona.",
					}),
				]);
			} else {
				expect(result).toMatchObject({ ok: true, count: 1 });
				expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
					expect.objectContaining({
						Location: "Pamati",
						Amounts: 2,
						Units: "m3",
					}),
				]);
			}
			expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		},
	);

	it("preserves source-backed amount and unit when checker asks to null them", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Concrete pour",
						Quantity: 45,
						Mrv: "m2",
						Comments: "Ieklats OSB 22 mm.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Checker confused completed scope with material thickness.",
					badSplitSignals: [],
					repairInstructions: "Set Amounts and Units to null.",
					expectedRecordCount: 1,
					repairActions: [
						{
							rowIndex: 0,
							field: "Amounts",
							operation: "set_null",
							reason: "Incorrectly treated 45 m2 as unsupported.",
						},
						{
							rowIndex: 0,
							field: "Units",
							operation: "set_null",
							reason: "Incorrectly treated m2 as unsupported.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "OSB 22 mm, ieklāti 45 m2.",
			requestedDate: "18-08-2026",
		});

		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: 45,
				Units: "m2",
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "repairable",
					repairActions: [
						expect.objectContaining({ field: "Amounts" }),
						expect.objectContaining({ field: "Units" }),
					],
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason:
						"Applied 0 structured checker field repair action(s); preserved 2 source-supported amount/unit pair repair action(s).",
				}),
			}),
		);
	});

	it.each([true, false])(
		"clears a duplicated note quantity only with grounded checker evidence: %s",
		async (grounded) => {
			const question = "Iebetonēti 12 m3 betona. Rakšanas apjoms jāprecizē.";
			structuredInvokeMock
				.mockResolvedValueOnce({
					records: [
						{ Activity: "Concrete pour", Quantity: 12, Mrv: "m3" },
						{
							Activity: "Piezīmes",
							Quantity: 12,
							Mrv: "m3",
							Comments: "Rakšanas apjoms jāprecizē.",
						},
					],
				})
				.mockResolvedValueOnce({
					parsed: {
						verdict: "repairable",
						reason: "Piezīmei nokopēts betonēšanas apjoms",
						badSplitSignals: [],
						repairInstructions: "Piezīmes apjomu un mērvienību atstāt null",
						expectedRecordCount: 2,
						coverageComplete: true,
						repairActions: ["Amounts", "Units"].map((field) => ({
							rowIndex: 1,
							field,
							operation: "set_null",
							reason: "Cita darba apjoms",
						})),
						rowReviews: [
							{
								rowIndex: 0,
								status: "accept",
								reason: "Pamatots",
								sourceText: grounded
									? "Iebetonēti 12 m3 betona."
									: "Iebetonēti 99 m3 betona.",
							},
							{
								rowIndex: 1,
								status: "needs_review",
								reason: "Nav rakšanas apjoma",
								sourceText: "Rakšanas apjoms jāprecizē.",
							},
						],
					},
				});
			saveSiteDiaryRecordMock.mockResolvedValue({
				ok: true,
				count: 2,
				recordIds: ["work", "note"],
			});
			const result = await extractAndSaveSiteDiary({
				question,
				requestedDate: "17-11-2026",
			});
			expect(result.ok).toBe(true);
			expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
				expect.objectContaining({
					Works: "Concrete pour",
					Amounts: 12,
					Units: "m3",
				}),
				expect.objectContaining({
					Works: "Piezīmes",
					Amounts: grounded ? null : 12,
					Units: grounded ? null : "m3",
				}),
			]);
			expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		},
	);

	it("nulls wrong amount unit pairs before checker and does not protect checker repair", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Concrete pour",
						Quantity: 45,
						Mrv: "m3",
						Hours: 4,
						Comments: "Ieklats OSB 22 mm.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Wrong quantity unit and unsupported hours.",
					badSplitSignals: [],
					repairInstructions: "Set Amounts, Units, and TimeInvolved to null.",
					expectedRecordCount: 1,
					repairActions: [
						{
							rowIndex: 0,
							field: "Amounts",
							operation: "set_null",
							reason: "45 m3 is not source-backed.",
						},
						{
							rowIndex: 0,
							field: "Units",
							operation: "set_null",
							reason: "m3 is not source-backed for 45.",
						},
						{
							rowIndex: 0,
							field: "TimeInvolved",
							operation: "set_null",
							reason: "No source-backed hours.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "OSB 22 mm, ieklāti 45 m2.",
			requestedDate: "18-08-2026",
		});

		const [checkerMessages] = structuredInvokeMock.mock.calls[1];
		const checkerHumanMessage = String(checkerMessages[1].content);
		expect(checkerHumanMessage).not.toContain("Amounts: 45");
		expect(checkerHumanMessage).not.toContain("Units: m3");
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: null,
				Units: null,
				TimeInvolved: null,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "repairable",
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason: "Applied 3 structured checker field repair action(s).",
				}),
			}),
		);
	});

	it("preserves cubic aliases when checker asks to null the m3 pair", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Material delivery",
						Quantity: 180,
						Mrv: "m3",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Checker incorrectly rejected a cubic amount alias.",
					badSplitSignals: [],
					repairInstructions: "Set Amounts and Units to null.",
					expectedRecordCount: 1,
					repairActions: [
						{
							rowIndex: 0,
							field: "Amounts",
							operation: "set_null",
							reason: "Incorrectly treated kubi as unsupported.",
						},
						{
							rowIndex: 0,
							field: "Units",
							operation: "set_null",
							reason: "Incorrectly treated kubi as unsupported.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Ievestas smilts 180 kubi.",
			requestedDate: "18-08-2026",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: 180,
				Units: "m3",
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "repairable",
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason:
						"Applied 0 structured checker field repair action(s); preserved 2 source-supported amount/unit pair repair action(s).",
				}),
			}),
		);
	});

	it("does not protect material dimensions as completed amounts", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Concrete pour",
						Quantity: 22,
						Mrv: "m2",
						Comments: "Izmantots OSB 22 mm.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Material dimension was removed from quantity fields.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 1,
					repairActions: [],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Izmantots OSB 22 mm.",
			requestedDate: "18-08-2026",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Amounts: null,
				Units: null,
			}),
		]);
	});
	//2
	it("saves only the original note when checker-guided repair is still rejected", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					...Object.fromEntries(
						["Material delivery", "Sand installation"].map((work) => [
							work,
							work,
						]),
					),
				},
			},
		});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["note-1"],
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Activity: "Material delivery",
						Quantity: 180,
						Mrv: "m3",
						Hours: 10,
					},
					{
						Activity: "Sand installation",
						Quantity: 120,
						Mrv: "m3",
						Hours: 10,
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "retry",
					reason: "Rows should be merged into one supported job.",
					badSplitSignals: ["structural repair required"],
					repairInstructions: "Merge into one supported row.",
					expectedRecordCount: 1,
				},
				raw: {},
			})
			.mockImplementationOnce(
				targetedRepairFixture(
					[
						{
							Activity: "Material delivery",
							Quantity: 180,
							Mrv: "m3",
							Hours: 10,
						},
						{
							Activity: "Sand installation",
							Quantity: 120,
							Mrv: "m3",
							Hours: 10,
						},
					].slice(0, 1),
				),
			)
			.mockResolvedValueOnce({
				parsed: {
					verdict: "retry",
					reason: "Repair still has unsupported rows.",
					badSplitSignals: ["structural repair required"],
					repairInstructions: "Merge into one supported row.",
					expectedRecordCount: 1,
				},
				raw: {},
			});

		const result = await extractAndSaveSiteDiary({
			question:
				"Šodien ievesta smilts 180m3, iestrādāti 120m3. Strādāja pa 10h ekskavators ar operātoru.",
			requestedDate: "18-08-2026",
		});

		expect(result).toMatchObject({ ok: true, savedAsNote: true, count: 1 });
		expect(result.content).not.toContain("Checker");
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Piezīmes",
				Amounts: null,
				TimeInvolved: null,
			}),
		]);
		const [, extractionConfig] = structuredInvokeMock.mock.calls[0];
		expect(extractionConfig).toEqual(
			expect.objectContaining({
				tags: expect.arrayContaining([
					"site-diary-checker:retry",
					"site-diary-checker:repair-applied",
					"site-diary-checker:failed",
				]),
				metadata: expect.objectContaining({
					siteDiaryCheckerRan: true,
					siteDiaryCheckerVerdict: "retry",
					siteDiaryCheckerAppliedRepair: true,
					siteDiaryCheckerRepairVerdict: "retry",
					siteDiaryCheckerSucceeded: false,
					siteDiaryCheckerPersistedAfterRepair: false,
				}),
			}),
		);
	});

	it("saves model-repaired rows after a final structured field repair", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					...Object.fromEntries(
						["Material delivery", "Backfilling"].map((work) => [work, work]),
					),
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Activity: "Backfilling",
						Area: "Project",
						Quantity: 120,
						Mrv: "m3",
						Hours: 10,
						Comments: "Piegāde un iestrāde kopā.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason: "Delivery and work were merged.",
					badSplitSignals: ["merged delivery and work"],
					repairInstructions:
						"Split delivery and backfilling into two source-backed rows.",
					expectedRecordCount: 2,
					repairActions: [],
				},
				raw: {},
			})
			.mockImplementationOnce(
				targetedRepairFixture([
					{
						Activity: "Material delivery",
						Area: "Project",
						Quantity: 180,
						Mrv: "m3",
						Hours: 10,
					},
					{
						Activity: "Backfilling",
						Area: "Project",
						Quantity: 120,
						Mrv: "m3",
						Hours: 10,
					},
				]),
			)
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Delivery row has copied work hours.",
					badSplitSignals: [],
					repairInstructions: "Set delivery TimeInvolved to null.",
					expectedRecordCount: 2,
					repairActions: [
						{
							rowIndex: 0,
							field: "TimeInvolved",
							operation: "set_null",
							reason: "No delivery time evidence.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 2,
			recordIds: ["record-delivery", "record-work"],
		});

		const result = await extractAndSaveSiteDiary({
			question:
				"Šodien ievesta smilts 180m3, iestrādāti 120m3. Strādāja pa 10h ekskavators ar operātoru.",
			requestedDate: "18-08-2026",
		});

		expect(result.ok).toBe(true);
		expect(structuredInvokeMock).toHaveBeenCalledTimes(4);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Material delivery",
				Amounts: 180,
				Units: "m3",
				TimeInvolved: null,
			}),
			expect.objectContaining({
				Works: "Backfilling",
				Amounts: 120,
				Units: "m3",
				TimeInvolved: 10,
			}),
		]);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "needs_model_repair",
					appliedRepair: true,
					repairVerdict: "accept",
					repairReason: "Applied 1 structured checker field repair action(s).",
				}),
			}),
		);
	});

	it("marks checker trace failure while preserving fallback save behavior", async () => {
		const warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [{ Area: "2. stāvs", Activity: "Concrete pour", Hours: 4 }],
			})
			.mockRejectedValueOnce(new Error("checker unavailable"));
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		const result = await extractAndSaveSiteDiary({
			question: "Šodien betonēšana 2. stāvā, 4h.",
			requestedDate: "18-08-2026",
		});

		warnSpy.mockRestore();
		expect(result.ok).toBe(true);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		const [, extractionConfig] = structuredInvokeMock.mock.calls[0];
		expect(extractionConfig).toEqual(
			expect.objectContaining({
				tags: expect.arrayContaining(["site-diary-checker:failed"]),
				metadata: expect.objectContaining({
					siteDiaryCheckerRan: true,
					siteDiaryCheckerSucceeded: false,
				}),
			}),
		);
	});

	it("repairs one-machine in-progress sub-actions back into one row before saving", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Works: {
				...siteConfig.Works,
				DropDownOptions: {
					...siteConfig.Works.DropDownOptions,
					excavation: "Excavation",
					backfill: "Backfilling",
				},
			},
		});
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: "Project",
						Activity: "Excavation",
						Comments:
							"No plkst. 15.00 Agris ar ekskavatoru veic zemes noņemšanu.",
					},
					{
						Area: "Project",
						Activity: "Backfilling",
						Comments: "No plkst. 15.00 Agris ar ekskavatoru veic šķembošanu.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "needs_model_repair",
					reason:
						"Viena mašīna un viens cilvēks veic saistītas iesāktas apakšdarbības vienā teikumā.",
					badSplitSignals: ["one actor sub-action split", "start time only"],
					repairInstructions:
						"Saglabā vienu ierakstu ar abām darbībām komentārā; neizdomā stundas no sākuma laika.",
					expectedRecordCount: 1,
					repairActions: [],
				},
				raw: {},
			})
			.mockImplementationOnce(
				targetedRepairFixture([
					{
						Area: "Project",
						Activity: "Excavation",
						Comments:
							"No plkst. 15.00 Agris ar ekskavatoru veic zemes noņemšanu un šķembošanu.",
					},
				]),
			)
			.mockResolvedValueOnce({
				parsed: {
					verdict: "accept",
					reason: "Viens korekts iesākta darba ieraksts.",
					badSplitSignals: [],
					repairInstructions: "",
					expectedRecordCount: 1,
					repairActions: [],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		const result = await extractAndSaveSiteDiary({
			question:
				"No plkst. 15.00 Agris ar ekskavatoru veic zemes noņemšanu un šķembošanu.",
			requestedDate: "18-08-2026",
		});

		expect(result.ok).toBe(true);
		expect(structuredInvokeMock).toHaveBeenCalledTimes(4);
		expect(saveSiteDiaryRecordMock).toHaveBeenCalledTimes(1);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Excavation",
			}),
		]);
		expect(
			saveSiteDiaryRecordMock.mock.calls[0][0].rows[0].TimeInvolved,
		).toBeNull();
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				checker: expect.objectContaining({
					verdict: "needs_model_repair",
					expectedRecordCount: 1,
					appliedRepair: true,
					repairVerdict: "accept",
				}),
			}),
		);
	});

	it("defaults a missing date in the backend", async () => {
		jest.useFakeTimers().setSystemTime(new Date("2026-07-01T21:30:00.000Z"));
		structuredInvokeMock.mockResolvedValue({
			records: [{ Area: "Building A", Activity: "Concrete pour", Quantity: 1 }],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		try {
			await siteDiaryToDatabaseTool.invoke({ question: "poured concrete" });
		} finally {
			jest.useRealTimers();
		}

		const [messages] = structuredInvokeMock.mock.calls[0];
		expect(messages[0].content).toContain("Atsauces datums: 02-07-2026");
		expect(messages[2].content).toBe("poured concrete");
	});

	it("normalizes an invented zero amount to null when the source has no quantity", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [{ Area: "Floor 2", Activity: "Concrete pour", Quantity: 0 }],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Šodien apmestas sienas 2 stāvā, 4h",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0].Amounts).toBeNull();
	});

	it("moves a model-misplaced hour amount to TimeInvolved", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Pamati",
					Activity: "Concrete pour",
					Quantity: 9.5,
					Mrv: "hour",
					Hours: null,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"Veikta smilts piebēršana pamatiem ar Bobcat operatoru, 9,5 stundas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: null,
				Units: null,
				TimeInvolved: 9.5,
			}),
		);
	});

	it("preserves wall count amount and nulls unsupported hallucinated hours", async () => {
		structuredInvokeMock
			.mockResolvedValueOnce({
				records: [
					{
						Area: null,
						Activity: "Wall construction",
						Quantity: 10,
						Mrv: "pcs",
						Hours: 11,
						Comments: "Samontētas 10 sienas.",
					},
				],
			})
			.mockResolvedValueOnce({
				parsed: {
					verdict: "repairable",
					reason: "Skaits ir source-backed, bet stundas nav norādītas avotā.",
					badSplitSignals: [],
					repairInstructions: "Set TimeInvolved to null.",
					expectedRecordCount: 1,
					repairActions: [
						{
							rowIndex: 0,
							field: "TimeInvolved",
							operation: "set_null",
							reason: "No source-backed hours.",
						},
					],
				},
				raw: {},
			});
		saveSiteDiaryRecordMock.mockResolvedValue({
			ok: true,
			count: 1,
			recordIds: ["record-1"],
		});

		await extractAndSaveSiteDiary({
			question: "Šodien samontējam 10 sienas",
			requestedDate: "01-09-2026",
		});

		expect(structuredInvokeMock).toHaveBeenCalledTimes(2);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Works: "Wall construction",
				Amounts: 10,
				Units: "pcs",
				TimeInvolved: null,
			}),
		);
		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				amountEvidenceWarnings: [
					expect.objectContaining({
						rowIndex: 0,
						status: "weak",
						amount: 10,
						units: "pcs",
					}),
				],
			}),
		);
	});

	it("nulls unsupported pcs amount when the source has no count evidence", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: null,
					Activity: "Wall construction",
					Quantity: 10,
					Mrv: "pcs",
					Hours: null,
					Comments: "Samontētas sienas.",
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Šodien samontējam sienas",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: null,
				Units: null,
				TimeInvolved: null,
			}),
		);
	});

	it("preserves decimal hours mapped to TimeInvolved", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Pamati",
					Activity: "Concrete pour",
					Quantity: null,
					Mrv: null,
					Hours: 9.5,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"Veikta smilts piebēršana pamatiem ar Bobcat operatoru, 9,5 stundas.",
		});

		expect(saveSiteDiaryRecordMock).toHaveBeenCalledWith(
			expect.objectContaining({
				rows: [
					expect.objectContaining({
						Amounts: null,
						Units: null,
						TimeInvolved: 9.5,
					}),
				],
				evalMetadata: { evaluationId: "eval-1" },
			}),
		);
	});

	it("infers two workers from row-local operator and helper role evidence", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Comments: {
				Type: "textInput",
				DisplayName: "Comments",
			},
		});
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Project",
					Activity: "Excavation",
					Quantity: 80,
					Mrv: "m3",
					Hours: 8,
					Workers: null,
					Comments:
						"Izrakti 80 m3 grunts ar ekskavatoru; strādāja ekskavatora operators un palīgstrādnieks.",
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"Grunts rakšana 80 kubi, grunts rakšana veica ekskavatoru operātors, strādāja arī palīgstrādnieks 8 stundas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Works: "Excavation",
				Amounts: 80,
				Units: "m3",
				TimeInvolved: 8,
				WorkersInvolved: 2,
			}),
		);
	});

	it("does not infer a worker count from a lone machinery operator mention", async () => {
		getConfigMock.mockResolvedValue({
			...siteConfig,
			Comments: {
				Type: "textInput",
				DisplayName: "Comments",
			},
		});
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Pamati",
					Activity: "Backfilling",
					Quantity: null,
					Mrv: null,
					Hours: 9.5,
					Workers: null,
					Comments: "Veikta smilts piebēršana pamatiem ar Bobcat operatoru.",
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"Veikta smilts piebēršana pamatiem ar Bobcat operatoru, 9,5 stundas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Works: "Backfilling",
				TimeInvolved: 9.5,
				WorkersInvolved: null,
			}),
		);
	});

	it.each([
		["9,5 stundas", 9.5, 9.5],
		["9.5h", 9.5, 9.5],
		["9:15", 9.25, 9.25],
		["9h15", 9.15, 9.25],
		["9 h 15 min", 9.15, 9.25],
		["9.15 stundas", 9.15, 9.25],
		["9.50 stundas", 9.5, 9.8333],
	])(
		"normalizes human duration input %s to decimal hours",
		async (durationText, modelHours, expectedHours) => {
			structuredInvokeMock.mockResolvedValue({
				records: [
					{
						Area: "Pamati",
						Activity: "Concrete pour",
						Quantity: null,
						Mrv: null,
						Hours: modelHours,
					},
				],
			});
			saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

			await siteDiaryToDatabaseTool.invoke({
				question: `Veikta smilts piebēršana pamatiem, ${durationText}.`,
			});

			expect(
				saveSiteDiaryRecordMock.mock.calls[0][0].rows[0].TimeInvolved,
			).toBe(expectedHours);
		},
	);

	it("nulls invented default workers and hours when the source has no labor evidence", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Project",
					Activity: "Concrete pour",
					Quantity: null,
					Mrv: null,
					Workers: 1,
					Hours: 1,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Pievieno BIS sistēmā, ka šodien iztīrījām telpu.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				WorkersInvolved: null,
				TimeInvolved: null,
			}),
		);
	});

	it("preserves explicit one worker and one hour from source evidence", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Project",
					Activity: "Concrete pour",
					Quantity: null,
					Mrv: null,
					Workers: 1,
					Hours: 1,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Iztīrīta telpa, 1 cilvēks, 1 stunda.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				WorkersInvolved: 1,
				TimeInvolved: 1,
			}),
		);
	});

	it("preserves source-supported quantities and decimal hours", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Pamati",
					Activity: "Concrete pour",
					Quantity: 20,
					Mrv: "m3",
					Hours: 9.5,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Piebērti 20 m3 smilts, 9,5 stundas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: 20,
				Units: "m3",
				TimeInvolved: 9.5,
			}),
		);
	});

	it("preserves Latvian cubic quantities expressed as kubi", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "Objekts",
					Activity: "Material delivery",
					Quantity: 180,
					Mrv: "m3",
				},
				{
					Area: "Objekts",
					Activity: "Excavation",
					Quantity: 80,
					Mrv: "m3",
				},
				{
					Area: "Pamati",
					Activity: "Backfilling",
					Quantity: 400,
					Mrv: "m3",
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 3 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"Ievestas smilts 180 kubi, grunts rakšana 80 kubi, smilts piebēršana pamatiem 400 kubi.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows).toEqual([
			expect.objectContaining({
				Works: "Material delivery",
				Amounts: 180,
				Units: "m3",
			}),
			expect.objectContaining({
				Works: "Excavation",
				Amounts: 80,
				Units: "m3",
			}),
			expect.objectContaining({
				Works: "Backfilling",
				Amounts: 400,
				Units: "m3",
			}),
		]);
	});

	it("preserves an m2 quantity expressed as Latvian kvadrātus", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: null,
					Activity: "Concrete pour",
					Quantity: 40,
					Mrv: "m2",
					Hours: 8,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Nošpaktelēju 40 kvadrātus, iztērēju astoņas stundas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: 40,
				Units: "m2",
				TimeInvolved: 8,
			}),
		);
	});

	it("preserves an m2 quantity expressed as Latvian kvadratmetru", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: null,
					Activity: "Concrete pour",
					Quantity: 100,
					Mrv: "m2",
					Hours: null,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question:
				"\u0160odien aizbeton\u0113ja 100 kvadr\u0101tmetru gr\u012bdas.",
		});

		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: 100,
				Units: "m2",
			}),
		);
	});

	it("nulls context numbers mapped to Amounts", async () => {
		structuredInvokeMock.mockResolvedValue({
			records: [
				{
					Area: "2 stāvs",
					Activity: "Concrete pour",
					Quantity: 2,
					Mrv: null,
					Workers: 2,
					Hours: 4,
				},
			],
		});
		saveSiteDiaryRecordMock.mockResolvedValue({ ok: true, count: 1 });

		await siteDiaryToDatabaseTool.invoke({
			question: "Šodien apmestas sienas 2 stāvā, 2 cilvēki, 4h",
		});

		const [, runnableConfig] = structuredInvokeMock.mock.calls[0];
		expect(runnableConfig).toEqual(
			expect.objectContaining({
				runName: "Structured Save - WhatsApp Text - Anna Bērziņa",
				tags: expect.arrayContaining([
					"sender:Anna Bērziņa",
					"workflow:whatsapp-site-manager:text",
					"site-diary-test",
				]),
				metadata: expect.objectContaining({
					workflowId: "whatsapp-site-manager:text",
					senderLabel: "Anna Bērziņa",
				}),
			}),
		);
		expect(saveSiteDiaryRecordMock.mock.calls[0][0].rows[0]).toEqual(
			expect.objectContaining({
				Amounts: null,
				Units: null,
				WorkersInvolved: 2,
				TimeInvolved: 4,
			}),
		);
		expect(runnableConfig.metadata).not.toHaveProperty(
			"siteDiaryValidationWarningCount",
		);
	});

	it("fast-path fallback does not persist", async () => {
		structuredInvokeMock.mockResolvedValue({
			action: "fallback",
			language: "lv",
			records: [],
			intentReason: "question",
			intentConfidence: 0.99,
		});

		const result = await extractAndSaveSiteDiary({
			question: "Vai darbi ir pabeigti?",
			allowFallback: true,
		});

		expect(result.action).toBe("fallback");
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("returns correction intent without creating a new diary row", async () => {
		structuredInvokeMock.mockResolvedValue({
			action: "correct_existing_report",
			language: "lv",
			records: [],
			intentReason: "The complete sentence asks to change the previous record",
			intentConfidence: 0.98,
		});

		const result = await extractAndSaveSiteDiary({
			question: "Izmaini daudzumu iepriekšējā ierakstā uz 10",
			allowFallback: true,
		});

		expect(result).toMatchObject({
			action: "correct_existing_report",
			count: 0,
		});
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("returns clarification intent without creating a new diary row", async () => {
		structuredInvokeMock.mockResolvedValue({
			action: "clarify",
			language: "lv",
			records: [],
			intentReason: "The standalone wording is ambiguous",
			intentConfidence: 0.55,
		});

		const result = await extractAndSaveSiteDiary({
			question: "Salabo",
			allowFallback: true,
		});

		expect(result).toMatchObject({ action: "clarify", count: 0 });
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("shadow extraction returns a save decision without persisting", async () => {
		structuredInvokeMock.mockResolvedValue({
			action: "save_new_report",
			language: "en",
			records: [{ Area: "Building A", Activity: "Concrete pour", Quantity: 2 }],
			intentReason: "completed work",
			intentConfidence: 0.99,
		});

		const result = await extractAndSaveSiteDiary({
			question: "Completed concrete pour today",
			allowFallback: true,
			persist: false,
		});

		expect(result).toMatchObject({
			action: "save_new_report",
			language: "en",
			ok: true,
			count: 1,
		});
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("does not execute without trusted app context", async () => {
		getSiteDiaryToolContextMock.mockReturnValue(undefined);

		const result = await siteDiaryToDatabaseTool.invoke(toolInput);

		expect(result).toBe(
			"Failed to save site diary entry. Reason: Trusted site diary context is unavailable",
		);
		expect(structuredInvokeMock).not.toHaveBeenCalled();
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("nests the save pipeline trace under the save_to_database tool", async () => {
		getSiteDiaryToolContextMock.mockReturnValue(undefined);
		const starts: Array<{
			kind: "tool" | "chain";
			runId: string;
			parentRunId?: string;
			runName?: string;
		}> = [];
		const callbacks = [
			{
				name: "trace-parent-test",
				handleToolStart(
					_tool: unknown,
					_input: string,
					runId: string,
					parentRunId?: string,
					_tags?: string[],
					_metadata?: Record<string, unknown>,
					runName?: string,
				) {
					starts.push({ kind: "tool", runId, parentRunId, runName });
				},
				handleChainStart(
					_chain: unknown,
					_inputs: unknown,
					runId: string,
					parentRunId?: string,
					_tags?: string[],
					_metadata?: Record<string, unknown>,
					_runType?: string,
					runName?: string,
				) {
					starts.push({ kind: "chain", runId, parentRunId, runName });
				},
			},
		];

		await siteDiaryToDatabaseTool.invoke(toolInput, { callbacks });

		const toolStart = starts.find((start) => start.kind === "tool");
		const pipelineStart = starts.find(
			(start) =>
				start.kind === "chain" &&
				start.runName ===
					"SiteDiarySavePipeline - WhatsApp Text - Anna Bērziņa",
		);
		expect(toolStart).toBeDefined();
		expect(pipelineStart).toEqual(
			expect.objectContaining({
				parentRunId: toolStart?.runId,
			}),
		);
	});
});

describe("replace_last_site_diary_batch correction operation", () => {
	const correctionTarget = {
		batch: {
			id: "batch-1",
			originalText: "Šodien salabojām durvis 2. stāvā, 5 gab., 2h.",
		},
		records: [
			{ id: "old-1", BISId: null, Date: new Date("2026-06-20T00:00:00.000Z") },
		],
	};

	beforeEach(() => {
		jest.clearAllMocks();
		getConfigMock.mockResolvedValue(siteConfig);
		systemPromptMock.mockResolvedValue("Extract site diary records");
		getSiteDiaryToolContextMock.mockReturnValue(trustedContext);
		buildSiteDiaryExtractionContextMock.mockResolvedValue({
			text: "Trusted site diary extraction context for site-1",
			metadata: {
				recentRecordCount: 0,
				schemaOptionCount: 0,
				truncated: false,
			},
		});
		getSiteDiaryCorrectionTargetMock.mockResolvedValue(correctionTarget);
		structuredInvokeMock.mockReset().mockImplementation(async (messages) =>
			String(messages[0].content).includes(
				"strict construction site diary extraction checker",
			)
				? {
						parsed: {
							verdict: "accept",
							reason: "Supported correction",
							badSplitSignals: [],
							repairActions: [],
							repairInstructions: "",
							expectedRecordCount: 1,
						},
						raw: {},
					}
				: {
						records: [
							{ Area: "2 stāvs", Activity: "Repair works", Quantity: 10 },
						],
					},
		);
		archiveAndReplaceSiteDiaryBatchMock.mockResolvedValue({
			ok: true,
			idempotent: false,
			oldCount: 1,
			count: 1,
			records: [
				{
					id: "new-1",
					siteId: "site-1",
					userId: "user-1",
					Location: "2 stāvs",
					Works: "Repair works",
					Amounts: 10,
				},
			],
		});
	});

	it("propagates evalMetadata from run context to archiveAndReplaceSiteDiaryBatch", async () => {
		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		expect(archiveAndReplaceSiteDiaryBatchMock).toHaveBeenCalledWith(
			expect.objectContaining({ evalMetadata: { evaluationId: "eval-1" } }),
		);
	});

	it("passes the target record date into correction extraction", async () => {
		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		const [messages] = structuredInvokeMock.mock.calls[0];
		expect(messages[0].content).toContain("Atsauces datums: 20-06-2026");
		expect(messages[2].content).not.toContain("Date is :");
	});

	it("requires the same pending correction to remain active through the write", async () => {
		getSiteDiaryToolContextMock.mockReturnValue({
			...trustedContext,
			originalMessage: "10 gab.",
			hasPendingCorrection: true,
		});

		await replaceLastSiteDiaryBatchOperation({ correction: "10 gab.", language: "lv" });

		expect(getSiteDiaryCorrectionTargetMock).toHaveBeenCalledWith(
			expect.objectContaining({ requirePendingCorrection: true }),
		);
		expect(archiveAndReplaceSiteDiaryBatchMock).toHaveBeenCalledWith(
			expect.objectContaining({ requirePendingCorrection: true, expectedTargetBatchId: "batch-1" }),
		);
	});

	it("uses current saved values as the baseline for a spoken follow-up correction", async () => {
		getSiteDiaryCorrectionTargetMock.mockResolvedValue({
			...correctionTarget,
			records: [
				{
					...correctionTarget.records[0],
					Works: "Repair works",
					Amounts: 8,
					Units: "gab.",
					TimeInvolved: 2,
					Comments: "Daudzums iepriekš precizēts uz 8 gab.",
					originalAudioUrl: "https://private.example/original-audio",
				},
				{
					id: "old-2",
					Works: "Concrete pour",
					Amounts: 12.5,
					Units: "m3",
					TimeInvolved: 4,
					Comments: "Šo darbu nemainīt.",
				},
			],
		});
		await replaceLastSiteDiaryBatchOperation({
			correction:
				"Par tām durvīm, tur bija trīs stundas, daudzumu atstāj kā ir.",
			language: "lv",
		});
		const source = String(structuredInvokeMock.mock.calls[0][0][2].content);
		expect(source).toContain("CURRENT SAVED RECORDS (trusted baseline)");
		expect(source).toContain('"Amounts":8');
		expect(source).toContain('"Works":"Concrete pour"');
		expect(source).toContain("12.5 m3");
		expect(source).toContain("Saglabā pārējos darbus un neskartos laukus");
		expect(source).toContain("tur bija trīs stundas");
		expect(source).not.toContain("https://private.example");
		expect(source).not.toContain('"id":"old-2"');
		expect(archiveAndReplaceSiteDiaryBatchMock).toHaveBeenCalledWith(
			expect.objectContaining({ expectedTargetBatchId: "batch-1" }),
		);
	});

	it("checks corrected rows before replacing the existing batch", async () => {
		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});
		expect(
			structuredInvokeMock.mock.calls.some(([messages]) =>
				String(messages[0].content).includes(
					"strict construction site diary extraction checker",
				),
			),
		).toBe(true);
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
		expect(archiveAndReplaceSiteDiaryBatchMock).toHaveBeenCalledTimes(1);
	});

	it("preserves the old batch when the corrected extraction cannot pass validation", async () => {
		structuredInvokeMock.mockImplementation(async (messages) =>
			String(messages[0].content).includes(
				"strict construction site diary extraction checker",
			)
				? {
						parsed: {
							verdict: "unsafe",
							reason: "The correction contains unsupported quantities",
							repairActions: [],
							repairInstructions: "",
							expectedRecordCount: 1,
						},
						raw: {},
					}
				: {
						records: [
							{ Area: "2 stāvs", Activity: "Repair works", Quantity: 10 },
						],
					},
		);
		const result = await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});
		expect(result.status).toBe("needs_clarification");
		expect(archiveAndReplaceSiteDiaryBatchMock).not.toHaveBeenCalled();
		expect(saveSiteDiaryRecordMock).not.toHaveBeenCalled();
	});

	it("forces replacement rows to keep the target record date", async () => {
		structuredInvokeMock.mockResolvedValueOnce({
			records: [
				{
					Area: "2 stāvs",
					Activity: "Repair works",
					Quantity: 10,
					Date: "2026-07-21T00:00:00.000Z",
				},
			],
		});

		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		expect(archiveAndReplaceSiteDiaryBatchMock).toHaveBeenCalledWith(
			expect.objectContaining({
				rows: [
					expect.objectContaining({
						Date: new Date("2026-06-20T00:00:00.000Z"),
					}),
				],
			}),
		);
	});

	it("records a structured save trace after a successful correction", async () => {
		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		expect(recordTraceMock).toHaveBeenCalledWith(
			expect.objectContaining({
				siteId: "site-1",
				userId: "user-1",
				date: "20-06-2026",
				mappedRows: [
					expect.objectContaining({
						Date: new Date("2026-06-20T00:00:00.000Z"),
					}),
				],
				persistedRecords: expect.arrayContaining([
					expect.objectContaining({ id: "new-1" }),
				]),
			}),
		);
	});

	it("does not record a trace when the correction fails", async () => {
		archiveAndReplaceSiteDiaryBatchMock.mockResolvedValue({
			ok: false,
			reason: "no-eligible-batch",
		});

		await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		expect(recordTraceMock).not.toHaveBeenCalled();
	});

	it("returns replaced status with new record count on success", async () => {
		const result = await replaceLastSiteDiaryBatchOperation({
			correction: "Izmaini daudzumu uz 10 gab.",
			language: "lv",
		});

		expect(result).toMatchObject({
			kind: "site_diary_correction",
			status: "replaced",
			oldRecordCount: 1,
			newRecordCount: 1,
		});
	});
});

describe("direct BIS read tools", () => {
	beforeEach(() => {
		jest.clearAllMocks();
		getSiteDiaryToolContextMock.mockReturnValue(trustedContext);
		getBisConnectionStatusMock.mockResolvedValue({ status: "ready" });
		readBisMaterialRecordsMock.mockResolvedValue({ count: 0, records: [] });
		readSiteDiaryBisStatusesMock.mockResolvedValue({ count: 0, records: [] });
	});

	it("reads connection state with trusted identity and no model-supplied arguments", async () => {
		const schema = bisConnectionStatusTool.schema as TestToolSchema;
		expect(Object.keys(schema.shape)).toEqual([]);

		const result = await bisConnectionStatusTool.invoke({
			siteId: "attacker-site",
			userId: "attacker-user",
		} as Parameters<typeof bisConnectionStatusTool.invoke>[0]);

		expect(getBisConnectionStatusMock).toHaveBeenCalledWith(
			{ siteId: "site-1", userId: "user-1" },
			{ connectionOverride: undefined },
		);
		expect(JSON.parse(String(result))).toEqual({ status: "ready" });
	});

	it("passes validated material and diary filters to regular read functions", async () => {
		await bisMaterialRecordsTool.invoke({ search: "Concrete", limit: 5 });
		await siteDiaryBisStatusesTool.invoke({
			submission: "sent",
			search: "walls",
			limit: 3,
		});

		expect(readBisMaterialRecordsMock).toHaveBeenCalledWith(
			{ siteId: "site-1", userId: "user-1" },
			{ search: "Concrete", limit: 5 },
		);
		expect(readSiteDiaryBisStatusesMock).toHaveBeenCalledWith(
			{ siteId: "site-1", userId: "user-1" },
			{ submission: "sent", search: "walls", limit: 3 },
		);
	});

	it("does not read BIS data without trusted site-manager context", async () => {
		getSiteDiaryToolContextMock.mockReturnValue(undefined);

		const result = await bisConnectionStatusTool.invoke({});

		expect(result).toContain("trusted site-manager context is unavailable");
		expect(getBisConnectionStatusMock).not.toHaveBeenCalled();
	});
});
