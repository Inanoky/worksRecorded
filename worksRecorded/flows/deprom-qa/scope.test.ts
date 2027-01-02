import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { handleQaRequest, handleSelectedQaText } from "./invite";
import { sampleBoard } from "./model";
import {
	authenticatedProject,
	digest,
	project,
	readBoard,
	updateState,
} from "./store";

const mockFirst = jest.fn();
const mockIdentity = jest.fn();
const mockUpdate = jest.fn();
const mockRow = jest.fn();
const mockAssign = jest.fn();
jest.mock("@/lib/production-flow/config-server", () => ({
	loadProductionFlowResolutionData: async () => ({
		assignment: { enabled: true, flowModuleKey: "deprom-qa" },
	}),
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		sitediarysettings: {
			findFirst: (...a: unknown[]) => mockFirst(...a),
			findUnique: (...args: unknown[]) => mockRow(...args),
			updateMany: (...a: unknown[]) => mockUpdate(...a),
			findMany: async () => [{ siteId: "site" }],
		},
		flowAssignment: { findUnique: () => mockAssign() },
		whatsAppIdentity: { findFirst: () => mockIdentity() },
		user: {
			findFirst: async ({ where }: { where: { id: string } }) =>
				where.id === "qa" ? { id: "qa", phone: "12345" } : null,
		},
	},
}));
const saved = process.env.META_PHONE_NUMBER_ID;
const token = "depqa." + "a".repeat(36) + "." + "b".repeat(43);
beforeEach(() => {
	jest.clearAllMocks();
	process.env.META_PHONE_NUMBER_ID = "sender";
	const sample = sampleBoard("Test");
	mockAssign.mockResolvedValue({ enabled: true, flowModuleKey: "deprom-qa" });
	mockRow.mockResolvedValue({
		id: "row",
		organizationId: "org",
		Site: { name: "Test", organizationId: "org" },
		targets: {
			kind: "deprom-qa",
			identityId: "identity",
			version: 42,
			flowId: "123",
			images: Array(6).fill(""),
			reports: sample.reports,
			panels: sample.panels,
			tickets: [{ digest: digest(token), expires: Date.now() + 60000 }],
		},
	});
	mockIdentity.mockResolvedValue({
		id: "identity",
		userId: "qa",
		waId: "12345",
		phone: "+12345",
	});
});
afterAll(() => {
	if (saved === undefined) delete process.env.META_PHONE_NUMBER_ID;
	else process.env.META_PHONE_NUMBER_ID = saved;
});
it("keeps all other sites on construction and requires both scopes", async () => {
	expect(await resolveFlowModuleKeyForRuntime({ organizationId: "org" })).toBe(
		"default-construction",
	);
	mockFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "site" });
	expect(
		await resolveFlowModuleKeyForRuntime({
			siteId: "other",
			organizationId: "org",
		}),
	).toBe("default-construction");
	expect(
		await resolveFlowModuleKeyForRuntime({
			siteId: "site",
			organizationId: "org",
		}),
	).toBe("deprom-qa");
	expect(mockFirst).toHaveBeenLastCalledWith(
		expect.objectContaining({
			where: {
				organizationId: "org",
				siteId: "site",
				targets: { path: ["kind"], equals: "deprom-qa" },
			},
		}),
	);
});
it("authorizes a verified inspector and denies invalid tokens, revoked access and unrelated accounts", async () => {
	expect(await readBoard("site", "other")).toBeNull();
	expect((await readBoard("site", "qa"))?.panels).toHaveLength(5);
	expect(await authenticatedProject(token)).toBeTruthy();
	expect(await authenticatedProject(token.slice(0, -1) + "c")).toBeNull();
	mockIdentity.mockResolvedValueOnce(null);
	expect(await authenticatedProject(token)).toBeNull();
	mockAssign.mockResolvedValueOnce({
		enabled: false,
		flowModuleKey: "deprom-qa",
	});
	expect(await authenticatedProject(token)).toBeNull();
	expect(await handleQaRequest("wrong", "12345")).toBe(false);
	expect(await handleQaRequest("sender", "someone-else")).toBe(false);
});
it("sends the published form and authenticated project link together only to the assigned inspector", async () => {
	const oldFetch = global.fetch;
	const oldAccess = process.env.META_ACCESS_TOKEN;
	const send = jest.fn().mockResolvedValue({
		ok: true,
		json: async () => ({ messages: [{ id: "mock-message" }] }),
	});
	try {
		global.fetch = send;
		process.env.META_ACCESS_TOKEN = "test";
		mockUpdate.mockResolvedValueOnce({ count: 1 });
		expect(await handleQaRequest("sender", "12345")).toBe(true);
		expect(send).toHaveBeenCalledTimes(1);
		const { to, interactive } = JSON.parse(send.mock.calls[0][1].body);
		expect(to).toBe("12345");
		expect(interactive.body.text).toContain(
			"https://www.worksrecorded.com/deprom-qa/site",
		);
		expect(interactive.body.text).not.toContain("depqa.");
		expect(interactive.action.parameters).toMatchObject({
			mode: "published",
			flow_id: "123",
			flow_action: "data_exchange",
		});
	} finally {
		global.fetch = oldFetch;
		if (oldAccess === undefined) delete process.env.META_ACCESS_TOKEN;
		else process.env.META_ACCESS_TOKEN = oldAccess;
	}
});
it("conditionally updates only the version the inspector reviewed", async () => {
	const p = await project("site");
	if (!p) throw Error();
	mockUpdate.mockResolvedValue({ count: 0 });
	expect(await updateState(p, p.state)).toBe(false);
	expect(mockUpdate.mock.calls[0][0].where).toEqual({
		id: "row",
		siteId: "site",
		organizationId: "org",
		targets: { path: ["version"], equals: 42 },
	});
});
const selected = {
	identity: { id: "identity" },
	user: {
		id: "qa",
		organizationId: "org",
		lastSelectedSiteIdforWhatsapp: "site",
	},
	worker: null,
	webhookIdentity: {
		phone: "12345",
		waId: "12345",
		bsuid: null,
		parentBsuid: null,
		username: null,
		businessPhoneNumberId: "sender",
		wabaId: null,
	},
	identityKey: "12345",
	replyTarget: "12345",
	fromForHandlers: "whatsapp:+12345",
};
it("offers the assigned inspection for free text, digits and booking words without looking up other sites", async () => {
	const oldFetch = global.fetch;
	const oldAccess = process.env.META_ACCESS_TOKEN;
	const send = jest.fn().mockResolvedValue({
		ok: true,
		json: async () => ({ messages: [{ id: "mock-message" }] }),
	});
	try {
		global.fetch = send;
		process.env.META_ACCESS_TOKEN = "test";
		mockUpdate.mockResolvedValue({ count: 1 });
		const texts = ["Hi", "1", "book", " DEPROM QA ", "Šodien pārbaude", "?"];
		for (const text of texts) {
			expect(await handleSelectedQaText("sender", selected, text)).toBe(true);
		}
		expect(send).toHaveBeenCalledTimes(texts.length);
		expect(mockRow).toHaveBeenCalledWith(
			expect.objectContaining({
				where: {
					siteId: "site",
					organizationId: "org",
					targets: { path: ["identityId"], equals: "identity" },
				},
			}),
		);
		for (const call of send.mock.calls) {
			const body = JSON.parse(call[1].body);
			expect(body).toMatchObject({
				to: "12345",
				interactive: {
					type: "flow",
					action: { parameters: { flow_id: "123", mode: "published" } },
				},
			});
		}
	} finally {
		global.fetch = oldFetch;
		if (oldAccess === undefined) delete process.env.META_ACCESS_TOKEN;
		else process.env.META_ACCESS_TOKEN = oldAccess;
	}
});
it("keeps project switching, unrelated identities, disabled flows and unselected sites out of the selected QA route", async () => {
	for (const value of ["", "   ", "Change", " Project ", "PROJEKTS"]) {
		expect(await handleSelectedQaText("sender", selected, value)).toBe(false);
	}
	expect(await handleSelectedQaText("other", selected, "Hi")).toBe(false);
	for (const patch of [
		{ user: null },
		{ identity: null },
		{ worker: { id: "worker" } },
		{ user: { ...selected.user, lastSelectedSiteIdforWhatsapp: null } },
		{ user: { ...selected.user, organizationId: "elsewhere" } },
		{ user: { ...selected.user, id: "somebody-else" } },
		{ identity: { id: "unknown" } },
		{ replyTarget: "other" },
	]) {
		expect(
			await handleSelectedQaText("sender", { ...selected, ...patch }, "Hi"),
		).toBe(false);
	}
	mockRow.mockResolvedValueOnce(null);
	expect(await handleSelectedQaText("sender", selected, "Hi")).toBe(false);
	mockAssign.mockResolvedValueOnce({
		enabled: false,
		flowModuleKey: "deprom-qa",
	});
	expect(await handleSelectedQaText("sender", selected, "Hi")).toBe(false);
	expect(mockUpdate).not.toHaveBeenCalled();
});
