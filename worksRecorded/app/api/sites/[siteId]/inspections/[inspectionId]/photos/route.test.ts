/** @jest-environment node */
import { revalidatePath } from "next/cache";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import { uploadInspectionPhoto } from "@/flows/sbstomme-construction/work-form-photos";
import { prisma } from "@/lib/utils/db";
import { POST } from "./route";

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/utils/requireUser", () => ({
	requireUser: async () => ({ id: "manager" }),
}));
jest.mock("@/flows/sbstomme-construction/access", () => ({
	approvedActor: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/work-form-photos", () => ({
	uploadInspectionPhoto: jest.fn(),
	deleteWorkFormPhotos: jest.fn(),
}));
jest.mock("@/lib/utils/db", () => {
	const db = {
		sbStommeInspection: { findFirst: jest.fn(), update: jest.fn() },
	};
	return { prisma: { ...db, $transaction: jest.fn(async (run) => run(db)) } };
});

const siteId = "sb-project";
const inspectionId = "dbe6507d-9f22-4ced-8fb9-cdf2769a9234";
const organizationId = "sb-org";
const context = { params: Promise.resolve({ siteId, inspectionId }) };
const origin = "https://example.test";
const photo = { key: "photo-key", url: "https://example.test/photo" };
const date = new Date("2026-12-17T00:00:00Z");
function photoRequest(accept = "application/json") {
	const input = new FormData();
	input.set(
		"photo",
		new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }),
		"photo.png",
	);
	return new Request(
		`${origin}/api/sites/${siteId}/inspections/${inspectionId}/photos`,
		{
			method: "POST",
			headers: { origin, accept },
			body: input,
		},
	);
}

beforeEach(() => {
	jest.clearAllMocks();
	jest.mocked(approvedActor).mockResolvedValue({
		organizationId,
		actor: { role: "foreman", siteId, userId: "manager" },
	});
	jest
		.mocked(prisma.sbStommeInspection.findFirst)
		.mockResolvedValue({ inspectionDate: date, photos: [] } as never);
	jest.mocked(uploadInspectionPhoto).mockResolvedValue(photo);
	jest.mocked(prisma.sbStommeInspection.update).mockResolvedValue({
		id: inspectionId,
		number: 12,
		inspectionDate: date,
		createdAt: date,
		updatedAt: date,
		supplier: "Piegādātājs",
		submittedBy: "Darbinieks",
		description: "",
		problems: [],
		photos: [photo.url],
		approvedAt: null,
	} as never);
});

it("adds a photo and returns the pending diary row directly to the inspection dialog", async () => {
	const response = await POST(photoRequest(), context);
	expect(response.status).toBe(200);
	expect(await response.json()).toMatchObject({
		ok: true,
		row: {
			id: `inspection:${inspectionId}`,
			sbStommeInspection: {
				photos: [photo.url],
				approvedAt: null,
				canReview: true,
			},
		},
	});
	expect(prisma.sbStommeInspection.update).toHaveBeenCalledWith(
		expect.objectContaining({
			where: { id: inspectionId, siteId, organizationId },
			data: { photos: { push: photo.url }, approvedAt: null, approvedBy: null },
		}),
	);
	expect(revalidatePath).not.toHaveBeenCalled();
});

it("retains the photo limit and rejects an unauthorized upload without saving files", async () => {
	jest.mocked(prisma.sbStommeInspection.findFirst).mockResolvedValueOnce({
		inspectionDate: date,
		photos: Array(6).fill(photo.url),
	} as never);
	const full = await POST(photoRequest(), context);
	expect(full.status).toBe(400);
	expect(await full.json()).toEqual({ ok: false, notice: "photo-limit" });
	jest.mocked(approvedActor).mockResolvedValueOnce(null);
	expect((await POST(photoRequest(), context)).status).toBe(404);
	expect(uploadInspectionPhoto).not.toHaveBeenCalled();
	expect(prisma.sbStommeInspection.update).not.toHaveBeenCalled();
});
