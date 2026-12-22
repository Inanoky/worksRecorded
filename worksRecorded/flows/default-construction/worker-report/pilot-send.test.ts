/** @jest-environment node */
import { createHash } from "node:crypto";
import sharp from "sharp";
import { GET, POST } from "@/app/api/public/limeni-pilot/route";
import { prisma } from "@/lib/utils/db";
import {
	listWasenderGroups,
	sendWasenderGroupImage,
	uploadWasenderReportImage,
	WasenderApiError,
} from "../visual/wasender-connections-api";
import { requireConnectedWasenderSession } from "../visual/wasender-connections-store";
import { authenticate, type Settings } from "./pilot-data";
import { onlyTestGroup, prepareReport, reportJpeg } from "./pilot-send";
import { type Pilot, TEST_GROUP } from "./report";

jest.mock("@/lib/utils/db", () => ({
	prisma: {
		site: { findFirstOrThrow: jest.fn() },
		documents: {
			findMany: jest.fn(),
			findFirst: jest.fn(),
			count: jest.fn(),
			createMany: jest.fn(),
			update: jest.fn(),
			deleteMany: jest.fn(),
		},
		constructionPlan: { findMany: jest.fn() },
		whatsAppTaskSend: { findFirst: jest.fn() },
		wasenderWhatsAppConnection: { findFirst: jest.fn() },
	},
}));
jest.mock("../visual/wasender-connections-store", () => ({
	WasenderConnectionError: class extends Error {},
	requireConnectedWasenderSession: jest.fn(),
}));
jest.mock("../visual/wasender-connections-api", () => ({
	...jest.requireActual("../visual/wasender-connections-api"),
	listWasenderGroups: jest.fn(),
	sendWasenderGroupImage: jest.fn(),
	uploadWasenderReportImage: jest.fn(),
}));
jest.mock("./pilot-data", () => ({
	...jest.requireActual("./pilot-data"),
	pilotData: jest.fn(),
	planImage: jest.fn(),
}));
jest.mock("node:timers/promises", () => ({ setTimeout: jest.fn() }));
const digest = (token: string) =>
	createHash("sha256").update(token).digest("hex");
const token = "a".repeat(43),
	setup = "b".repeat(43);
const config: Settings = {
	tokenHash: digest(token),
	setupHash: digest(setup),
	until: Date.now() + 1000000,
	groupId: "120000000000@g.us",
	siteId: crypto.randomUUID(),
	taskId: crypto.randomUUID(),
	previousSendId: crypto.randomUUID(),
};
const revision = "c".repeat(64);
const floor = {
	label: "2. stāvs",
	width: 720,
	height: 720,
	scale: 100,
	image: "",
};
const polygons = [
	[
		{ x: 0, y: 0 },
		{ x: 1, y: 0 },
		{ x: 0, y: 1 },
	],
];
const data: Pilot = {
	site: "Test",
	worker: "Tester",
	floors: [floor],
	tasks: [
		{
			work: "Estrich",
			type: "Estrich",
			floor: 0,
			quantity: 320,
			start: "2025-01-02",
			finish: "2025-01-03",
			polygons,
		},
	],
};
const payload = {
	requestId: crypto.randomUUID(),
	floor: 0,
	task: 0,
	points: null,
	type: "Estrich",
	fields: { date: "2025-01-02", bags: "12", thickness: "60", notes: "" },
	revision,
};
const group = { id: config.groupId, name: TEST_GROUP };
const origin = "https://example.test";
const request = (action: string, key = token, body?: FormData) =>
	new Request(`${origin}/api/public/limeni-pilot?action=${action}`, {
		method: body ? "POST" : "GET",
		body,
		headers: { authorization: `Bearer ${key}`, origin },
	});
const env = process.env.LIMENI_REPORT_PILOT;
afterAll(() => {
	if (env) process.env.LIMENI_REPORT_PILOT = env;
	else delete process.env.LIMENI_REPORT_PILOT;
});
beforeEach(async () => {
	jest.clearAllMocks();
	process.env.LIMENI_REPORT_PILOT = JSON.stringify(config);
	const mock = jest.requireMock("./pilot-data");
	mock.pilotData.mockResolvedValue({
		data,
		revision,
		pages: [{ url: "private" }],
	});
	mock.planImage.mockResolvedValue(
		await sharp({
			create: { width: 720, height: 720, channels: 3, background: "white" },
		})
			.png()
			.toBuffer(),
	);
	(prisma.whatsAppTaskSend.findFirst as jest.Mock).mockResolvedValue({
		senderUserId: "owner",
		senderAddress: "+37120000000",
	});
	(prisma.wasenderWhatsAppConnection.findFirst as jest.Mock).mockResolvedValue({
		id: "owned",
	});
	(requireConnectedWasenderSession as jest.Mock).mockResolvedValue({
		token: "session",
		phone: "+37120000000",
	});
	(listWasenderGroups as jest.Mock).mockResolvedValue([group]);
	(prisma.documents.findFirst as jest.Mock).mockResolvedValue(null);
	(prisma.documents.count as jest.Mock).mockResolvedValue(0);
	(prisma.documents.createMany as jest.Mock).mockResolvedValue({ count: 1 });
	(uploadWasenderReportImage as jest.Mock).mockResolvedValue(
		"https://example.test/upload",
	);
});
function submit(raw: unknown = payload) {
	const body = new FormData();
	body.append("payload", JSON.stringify(raw));
	return POST(request("send", token, body));
}
it("separates setup, download and report capabilities and rejects expired access", async () => {
	expect((await GET(request("setup"))).status).toBe(403);
	expect((await POST(request("setup", token, new FormData()))).status).toBe(
		403,
	);
	expect((await GET(request("load", setup))).status).toBe(403);
	expect((await GET(request("floor", "bad"))).status).toBe(403);
	expect(await (await GET(request("load"))).json()).toEqual({ data, revision });
	expect(authenticate(request("setup", setup), true)).toEqual(config);
	process.env.LIMENI_REPORT_PILOT = JSON.stringify({ ...config, until: 1 });
	expect((await submit()).status).toBe(403);
	expect(sendWasenderGroupImage).not.toHaveBeenCalled();
});
it("requires the historical ID and the exact name even if a lookalike exists", async () => {
	expect(() =>
		onlyTestGroup(config, [{ ...group, id: "123456789012@g.us" }]),
	).toThrow();
	expect(() =>
		onlyTestGroup(config, [{ ...group, name: "Daily reports" }]),
	).toThrow();
	(listWasenderGroups as jest.Mock).mockResolvedValue([
		{ ...group, id: "123456789012@g.us" },
	]);
	expect((await submit()).status).toBe(409);
	expect(uploadWasenderReportImage).not.toHaveBeenCalled();
	expect(sendWasenderGroupImage).not.toHaveBeenCalled();
});
it("rejects destination and m2 overrides, invalid geometry and stale tasks", async () => {
	for (const patch of [
		{ group: group.id },
		{ area: 100 },
		{ task: 3 },
		{ type: "ThermoWhite" },
		{ points: [{ x: 0, y: 1 }] },
		{ task: null },
		{ revision: "d".repeat(64) },
	]) {
		expect((await submit({ ...payload, ...patch })).status).toBe(409);
	}
	expect(sendWasenderGroupImage).not.toHaveBeenCalled();
	const result = prepareReport(data, revision, {
		...payload,
		task: null,
		points: polygons[0],
	});
	expect(result.text).toContain("322,58 m²");
});
it("sends one marked drawing and caption only to the approved group and prevents repeats", async () => {
	(sendWasenderGroupImage as jest.Mock)
		.mockRejectedValueOnce(new WasenderApiError(429))
		.mockResolvedValue("1");
	expect(await (await submit()).json()).toEqual({ accepted: true });
	expect(sendWasenderGroupImage).toHaveBeenCalledTimes(2);
	expect(sendWasenderGroupImage).toHaveBeenCalledWith(
		"session",
		group.id,
		expect.stringContaining("322,58 m²"),
		"https://example.test/upload",
	);
	const { description } = (prisma.documents.update as jest.Mock).mock
		.calls[0][0].data;
	(prisma.documents.findFirst as jest.Mock).mockResolvedValue({ description });
	expect((await submit()).status).toBe(200);
	expect(
		(await submit({ ...payload, fields: { ...payload.fields, bags: "37" } }))
			.status,
	).toBe(409);
	expect(uploadWasenderReportImage).toHaveBeenCalledTimes(1);
});
it("keeps a pending receipt when the provider does not confirm the send", async () => {
	(sendWasenderGroupImage as jest.Mock).mockRejectedValueOnce(Error("timeout"));
	expect((await submit()).status).toBe(409);
	expect(prisma.documents.deleteMany).not.toHaveBeenCalled();
	expect(sendWasenderGroupImage).toHaveBeenCalledTimes(1);
});
it("keeps the overlay aligned above optional photos", async () => {
	const png = await sharp({
		create: { width: 720, height: 720, channels: 3, background: "white" },
	})
		.png()
		.toBuffer();
	const photo = new File([new Uint8Array(png)], "test.png", {
		type: "image/png",
	});
	const both = await reportJpeg(floor, polygons, png, [photo]);
	const meta = await sharp(both).metadata();
	expect(meta.width).toBe(1600);
	expect(meta.height).toBeGreaterThan(2000);
	const pixel = await sharp(both)
		.extract({ left: 495, top: 200, width: 1, height: 1 })
		.raw()
		.toBuffer();
	expect(pixel[1]).toBeGreaterThan(pixel[0]);
});
