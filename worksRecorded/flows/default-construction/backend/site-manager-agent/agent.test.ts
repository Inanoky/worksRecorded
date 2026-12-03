import { getPendingSiteDiaryCorrection } from "@/server/actions/site-diary-actions";
import { getSiteManagerToolContext } from "@/server/ai-flows/agents/whatsapp-agent/SiteManagerAgentForSiteManagerRoute/siteDiaryToolContext";
import talkToWhatsappAgent from "./agent";
import { extractAndSaveSiteDiary, replaceLastSiteDiaryBatchOperation } from "./tools";

jest.mock("@/server/actions/site-diary-actions", () => ({
	getPendingSiteDiaryCorrection: jest.fn(),
}));
jest.mock("@/server/actions/whatsapp-actions", () => ({
	getUserFullNameById: jest.fn(),
}));
jest.mock("./prompts", () => ({
	systemPromptFunction: jest.fn(),
}));
jest.mock("./tools", () => ({
	extractAndSaveSiteDiary: jest.fn(),
	replaceLastSiteDiaryBatchOperation: jest.fn(),
}));

beforeEach(() => {
	jest.clearAllMocks();
	jest.replaceProperty(process, "env", {
		...process.env,
		WHATSAPP_SITE_MANAGER_FAST_PATH_MODE: "on",
	});
	jest.mocked(getPendingSiteDiaryCorrection).mockResolvedValue({
		id: "correction-1",
		siteId: "site-1",
		userId: "user-1",
		targetBatchId: "previous-batch",
		requestedByMessageId: "wamid.previous",
		replyToSourceMessageId: null,
		status: "pending",
		createdAt: new Date(),
		updatedAt: new Date(),
	});
});

afterEach(() => {
	jest.restoreAllMocks();
});

it("routes a dated work report directly to the new-save flow while a correction is pending", async () => {
	jest.mocked(extractAndSaveSiteDiary).mockImplementationOnce(async () => {
		expect(getSiteManagerToolContext()?.hasPendingCorrection).toBe(false);
		return {
			action: "save_new_report",
			correctionMode: "not_applicable",
			language: "lv",
			ok: true,
			count: 1,
			content: "",
		};
	});

	const question = "01.12.2026 Smilts apbērums 9.43m3";
	const reply = await talkToWhatsappAgent(question, "site-1", "user-1");

	expect(reply).toContain("saglabāju 1 darbu ierakstu");
	expect(extractAndSaveSiteDiary).toHaveBeenCalledWith(
		expect.objectContaining({
			question,
			requestedDate: "01-12-2026",
			allowFallback: false,
		}),
	);
	expect(replaceLastSiteDiaryBatchOperation).not.toHaveBeenCalled();
});

it("treats a quantity-only follow-up as a correction while its session is active", async () => {
	jest.mocked(extractAndSaveSiteDiary).mockResolvedValueOnce({
		action: "correct_existing_report",
		correctionMode: "supplied",
		language: "lv",
		ok: true,
		count: 0,
		content: "",
	});
	jest.mocked(replaceLastSiteDiaryBatchOperation).mockResolvedValueOnce({
		kind: "site_diary_correction",
		status: "replaced",
		language: "lv",
		newRecordCount: 1,
	});

	await talkToWhatsappAgent("10 gab.", "site-1", "user-1");

	expect(replaceLastSiteDiaryBatchOperation).toHaveBeenCalledWith({
		correction: "10 gab.",
		language: "lv",
	});
});
