/** @jest-environment node */

import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { maxToolPhotoBytes } from "@/flows/sbstomme-construction/tool-inventory/model";
import { readMoveInventory } from "@/flows/sbstomme-construction/tool-inventory/move/move-data";
import { recognizeToolSerials } from "@/flows/sbstomme-construction/tool-inventory/photo-ocr";
import { POST } from "./route";

const mockUser = jest.fn();
const mockAccess = jest.fn();
const mockDb = {
	user: { findFirst: jest.fn() },
	site: { findMany: jest.fn() },
	sbStommeTool: { findMany: jest.fn() },
};
jest.mock("@/lib/utils/db", () => ({
	get prisma() {
		return mockDb;
	},
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: () => mockUser() }));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	approvedActor: (...args: unknown[]) => mockAccess(...args),
}));
jest.mock("@/flows/sbstomme-construction/tool-inventory/photo-ocr", () => ({
	...jest.requireActual(
		"@/flows/sbstomme-construction/tool-inventory/photo-ocr",
	),
	recognizeToolSerials: jest.fn(),
}));

const organizationId = SB_STOMME_ORGANIZATION_ID;
const site = { id: "p1", name: "Rīga" };
const load = () =>
	readMoveInventory(mockDb as unknown as Prisma.TransactionClient, "manager");

function scan(body: BodyInit, contentType = "image/jpeg", length?: number) {
	return POST(
		new Request("https://example.test/scan", {
			method: "POST",
			headers: {
				"Content-Type": contentType,
				...(length ? { "Content-Length": String(length) } : {}),
			},
			body,
		}),
		{ params: Promise.resolve({ siteId: site.id }) },
	);
}

beforeEach(() => {
	jest.resetAllMocks();
	mockUser.mockResolvedValue({ id: "manager" });
	mockAccess.mockResolvedValue({ organizationId, actor: { role: "foreman" } });
	mockDb.user.findFirst.mockResolvedValue({
		firstName: "Jānis",
		lastSelectedSiteIdforWhatsapp: site.id,
	});
	mockDb.site.findMany.mockResolvedValue([site]);
	mockDb.sbStommeTool.findMany.mockResolvedValue([]);
});

it("requires a web session and a selected project even when opened from WhatsApp", async () => {
	mockUser.mockRejectedValueOnce(new Error("signed out"));
	expect((await scan("photo")).status).toBe(401);
	mockDb.user.findFirst.mockResolvedValueOnce({
		lastSelectedSiteIdforWhatsapp: null,
	});
	expect(await load()).toBeNull();
	expect(mockAccess).not.toHaveBeenCalled();
	expect(mockDb.sbStommeTool.findMany).not.toHaveBeenCalled();
});

it.each([
	null,
	{ organizationId, actor: { role: "worker" } },
	{ organizationId: "foreign", actor: { role: "project_manager" } },
])(
	"rejects unauthorized inventory and photo access before OCR (%j)",
	async (access) => {
		mockAccess.mockResolvedValue(access);
		expect(await load()).toBeNull();
		expect((await scan("photo")).status).toBe(403);
		expect(mockDb.sbStommeTool.findMany).not.toHaveBeenCalled();
		expect(recognizeToolSerials).not.toHaveBeenCalled();
	},
);

it.each(["foreman", "project_manager"])(
	"loads all active SB tools for a %s",
	async (role) => {
		mockAccess.mockResolvedValue({ organizationId, actor: { role } });
		mockDb.sbStommeTool.findMany.mockResolvedValue([
			{ id: "t1", locationKind: "unknown", photo: { updatedAt: new Date(0) } },
		]);
		expect(await load()).toEqual({
			site,
			projects: [site],
			tools: [
				{
					id: "t1",
					locationKind: "unknown",
					photoUpdatedAt: new Date(0).toISOString(),
				},
			],
		});
		expect(mockDb.user.findFirst).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { id: "manager", organizationId, status: "active" },
			}),
		);
		expect(mockAccess).toHaveBeenCalledWith(
			mockDb,
			site.id,
			{ kind: "user", id: "manager" },
			organizationId,
		);
		const query = mockDb.sbStommeTool.findMany.mock.calls[0][0];
		expect(query.where).toEqual({ organizationId, writtenOffAt: null });
		expect(query.take).toBeUndefined();
	},
);

it("rejects oversized or invalid photos before recognition", async () => {
	expect((await scan("x", "image/jpeg", maxToolPhotoBytes + 1)).status).toBe(
		413,
	);
	expect((await scan("x", "text/plain")).status).toBe(415);
	expect((await scan("malformed")).status).toBe(400);
	expect(recognizeToolSerials).not.toHaveBeenCalled();
});

it("returns only normalized serials and never caches the photo result", async () => {
	const image = await sharp({
		create: { width: 20, height: 20, channels: 3, background: "white" },
	})
		.jpeg()
		.toBuffer();
	jest
		.mocked(recognizeToolSerials)
		.mockResolvedValueOnce([
			{
				photo: 1,
				serials: ["00 231", "00231", "A-10"],
				manufacturer: null,
				model: null,
			},
		]);
	const response = await scan(new Uint8Array(image));
	expect(response.status).toBe(200);
	expect(response.headers.get("Cache-Control")).toContain("no-store");
	expect(await response.json()).toEqual({ serials: ["00231", "A-10"] });
	expect(recognizeToolSerials).toHaveBeenCalledTimes(1);
	jest
		.mocked(recognizeToolSerials)
		.mockRejectedValueOnce(new Error("internal error"));
	const failed = await scan(new Uint8Array(image));
	expect(failed.status).toBe(503);
	expect(await failed.text()).toContain("meklējiet manuāli");
});
