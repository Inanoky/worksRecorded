import { Prisma } from "@prisma/client";
import { recognizeToolSerials } from "@/flows/sbstomme-construction/tool-inventory/photo-ocr";
import { downloadWorkFormPhoto } from "@/flows/sbstomme-construction/work-form-photos";
import { readToolPhotoBatchStep } from "./sbstomme-tool-photos";

const mockFindBatch = jest.fn();
const mockUpdateBatch = jest.fn();

jest.mock("@/lib/utils/db", () => ({
	prisma: {
		sbStommeToolPhotoBatch: {
			findUnique: (...args: unknown[]) => mockFindBatch(...args),
			updateMany: (...args: unknown[]) => mockUpdateBatch(...args),
		},
	},
}));
jest.mock("@/flows/sbstomme-construction/work-form-photos", () => ({
	...jest.requireActual("@/flows/sbstomme-construction/work-form-photos"),
	downloadWorkFormPhoto: jest.fn(),
}));
jest.mock("@/flows/sbstomme-construction/tool-inventory/photo-ocr", () => ({
	prepareToolPhoto: jest.fn((bytes: Buffer) => bytes),
	recognizeToolSerials: jest.fn(),
}));
jest.mock("workflow", () => ({ createHook: jest.fn() }));

it("persists one bounded chunk at a time and resumes without reading completed photos again", async () => {
	const bytes = Buffer.from("photo");
	const media = Array.from({ length: 10 }, (_, index) => ({
		cdn_url: `https://mmg.whatsapp.net/photo-${index + 1}`,
		encryption_metadata: {
			encryption_key: "test",
			hmac_key: "test",
			iv: "test",
			encrypted_hash: "test",
			plaintext_hash: "test",
		},
	}));
	let batch: { media: Prisma.JsonArray | null; results: Prisma.JsonValue } = {
		media,
		results: null,
	};
	mockFindBatch.mockImplementation(async () => ({
		...batch,
		photoCount: 10,
		mediaExpiresAt: new Date(Date.now() + 60_000),
	}));
	mockUpdateBatch.mockImplementation(
		async ({ data, where }: Prisma.SbStommeToolPhotoBatchUpdateManyArgs) => {
			expect(where?.results).toEqual({
				equals: batch.results ?? Prisma.DbNull,
			});
			batch = {
				media: data.media === Prisma.DbNull ? null : batch.media,
				results: data.results as Prisma.JsonValue,
			};
			return { count: 1 };
		},
	);
	jest.mocked(downloadWorkFormPhoto).mockImplementation(async (item) => {
		if ((item as { cdn_url: string }).cdn_url === media[3].cdn_url)
			throw new Error("Missing photo");
		return { bytes, ext: "jpg", mimeType: "image/jpeg" };
	});
	const recognize = jest.mocked(recognizeToolSerials);
	recognize.mockImplementation(async (photos) =>
		photos.map(({ photo }) => ({
			photo,
			manufacturer: photo <= 2 ? "Hilti" : null,
			model: photo <= 2 ? "TE-6" : null,
			serials:
				photo === 10
					? ["  \t"]
					: photo === 1
						? [" 00 01 ", "H\u00A0L-\u200B22 ", "hl-22"]
						: [String(photo)],
		})),
	);

	expect(await readToolPhotoBatchStep("test")).toBe(true);
	expect((batch.results as Prisma.JsonArray).slice(3)).toEqual(
		Array(7).fill({ status: "pending", serials: [] }),
	);
	expect((batch.results as Prisma.JsonArray)[0]).toEqual({
		status: "read",
		serials: ["0001", "HL-22"],
	});
	expect((batch.results as Prisma.JsonArray)[1]).toMatchObject({
		manufacturer: "Hilti",
		model: "TE-6",
		serials: ["2"],
	});
	expect(batch.media).toBe(media);
	expect(await readToolPhotoBatchStep("test")).toBe(true);
	expect(await readToolPhotoBatchStep("test")).toBe(true);
	expect(await readToolPhotoBatchStep("test")).toBe(false);
	expect(await readToolPhotoBatchStep("test")).toBe(false);
	expect(
		recognize.mock.calls.map(([photos]) => photos.map(({ photo }) => photo)),
	).toEqual([[1, 2, 3], [5, 6], [7, 8, 9], [10]]);
	expect(downloadWorkFormPhoto).toHaveBeenCalledTimes(10);
	expect(batch.media).toBeNull();
	expect((batch.results as Prisma.JsonArray)[3]).toEqual({
		status: "failed",
		serials: [],
	});
	expect((batch.results as Prisma.JsonArray)[9]).toEqual({
		status: "unreadable",
		serials: [],
	});
});
