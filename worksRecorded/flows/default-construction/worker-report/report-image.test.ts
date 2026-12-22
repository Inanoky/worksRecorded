import { reportFile } from "./report-image";

it("encodes the original plan canvas without adding a report header", async () => {
	const plan = document.createElement("canvas");
	const image = new Blob(["drawing"], { type: "image/jpeg" });
	plan.toBlob = jest.fn((done: BlobCallback) => done(image));
	const file = await reportFile(plan, "2026-12-22", []);
	expect(plan.toBlob).toHaveBeenCalledWith(
		expect.any(Function),
		"image/jpeg",
		expect.any(Number),
	);
	expect(file.name).toBe("Limeni-2026-12-22.jpg");
	expect(file.size).toBe(image.size);
});
