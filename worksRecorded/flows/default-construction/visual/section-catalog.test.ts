import { createHash } from "node:crypto";
import {
	sectionCatalogForProject,
	sectionDrawingForProject,
} from "./section-catalog";
import { readSectionDrawing } from "./section-drawing-store";
import { readVisualSections, VISUAL_SECTIONS_KEY } from "./sections";

it("offers all 18 reviewed details only for the drawing's project and preserves custom options", () => {
	expect(sectionCatalogForProject("Šmerļa iela 3")).toHaveLength(18);
	expect(
		readVisualSections(
			{ otherSettings: { [VISUAL_SECTIONS_KEY]: ["pa1.6", "Custom"] } },
			"Šmerļa iela 3",
		),
	).toHaveLength(19);
	expect(sectionCatalogForProject("Other project")).toEqual([]);
	expect(sectionDrawingForProject("Other project", "PA1.6")).toBeUndefined();
});

it("serves only the selected crop and never treats a section value as a file path", async () => {
	const drawing = await readSectionDrawing("Šmerļa iela 3", "PA1.6");
	expect(drawing?.code).toBe("PA1.6");
	expect(drawing?.bytes.subarray(0, 8).toString("hex")).toBe(
		"89504e470d0a1a0a",
	);
	expect(await readSectionDrawing("Šmerļa iela 3", "../../.env")).toBeNull();
	expect(await readSectionDrawing("Other project", "PA1.6")).toBeNull();
});

it("offers the 24 Raudas detail variants only for the matching project", () => {
	for (const name of [
		"Raudas iela, Tukums",
		"Raudas iela 16",
		"Raudas iela 16, Tukums",
	]) {
		const sections = sectionCatalogForProject(name);
		expect(sections).toHaveLength(24);
		expect(new Set(sections.map((item) => item.code)).size).toBe(24);
		expect(sections.map((item) => item.code)).toEqual(
			expect.arrayContaining([
				"PT-01*",
				"PT-03-1",
				"PT-03-2",
				"PT-03-3",
				"PT-15",
			]),
		);
		expect(readVisualSections({}, name)).toHaveLength(24);
	}
	expect(sectionDrawingForProject("Šmerļa iela 3", "PT-03-1")).toBeUndefined();
	expect(
		sectionDrawingForProject("Raudas iela, Tukums", "PA1.6"),
	).toBeUndefined();
	expect(sectionCatalogForProject("Raudas iela 160")).toEqual([]);
});

it("loads every Raudas crop and retains its source drawing provenance", async () => {
	for (const section of sectionCatalogForProject("Raudas iela, Tukums")) {
		const drawing = await readSectionDrawing(
			"Raudas iela, Tukums",
			section.code,
		);
		expect(drawing?.bytes.subarray(0, 8).toString("hex")).toBe(
			"89504e470d0a1a0a",
		);
		expect(section).toEqual(
			expect.objectContaining({
				sourceSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
				sourcePage: 1,
				sourceUrl: expect.stringContaining(
					"/9504975c-5121-4c26-b1d9-181477ccc72d/plans/",
				),
			}),
		);
	}
	expect(
		await readSectionDrawing("Raudas iela, Tukums", "../../ar-701/PA1.6.png"),
	).toBeNull();
});

it("loads all eight UPB BP-8 details only for the Hipokrātu iela 2 project", async () => {
	const project = "Hipokrātu iela 2, Rīga (UPB)";
	const sections = sectionCatalogForProject(project);
	expect(sections.map((section) => section.code)).toEqual([
		"P-1.3",
		"P-1.4",
		"P-2.4",
		"P-2.7",
		"P-3.3",
		"P-3.4",
		"P-3.5",
		"P-3.6",
	]);
	expect(readVisualSections({}, project)).toEqual(
		sections.map((section) => section.code),
	);
	expect(sectionCatalogForProject("Hipokrātu iela")).toEqual([]);
	expect(sectionDrawingForProject("Šmerļa iela 3", "P-2.4")).toBeUndefined();
	for (const section of sections) {
		const drawing = await readSectionDrawing(project, section.code);
		expect(drawing?.code).toBe(section.code);
		expect(drawing?.bytes.subarray(0, 8).toString("hex")).toBe(
			"89504e470d0a1a0a",
		);
		expect(section).toEqual(
			expect.objectContaining({
				sourceSha256:
					"f0ddde95a9badf081a65a4b2a269e327fac8610f37a1a93df361d2ec3832fc06",
			}),
		);
	}
	expect(await readSectionDrawing(project, "../../.env")).toBeNull();
});

it("keeps the NEWCOM details separate from UPB and the basement", async () => {
	const project = "Hipokrātu iela 2, Rīga (NEWCOM) 1. un 3.k";
	const codes = [
		"GR100",
		"GR200",
		"GR210",
		"GR211",
		"GR220",
		"GR230",
		"GR240",
		"GR300",
		"GR600",
	];
	const config = { otherSettings: { [VISUAL_SECTIONS_KEY]: codes } };
	expect(readVisualSections(config, project)).toEqual(codes);
	expect(readVisualSections({}, project)).toEqual(codes);
	for (const code of codes) {
		const drawing = await readSectionDrawing(project, code);
		expect(drawing).toMatchObject({
			code,
			sourcePage: 1,
			sourceSha256:
				"3a024dddb546b5a8859030d7ecf07aca7c65fc446879c010f48a180388b4f539",
			sha256: createHash("sha256")
				.update(drawing?.bytes ?? "")
				.digest("hex"),
		});
		expect(drawing?.bytes.subarray(0, 8).toString("hex")).toBe(
			"89504e470d0a1a0a",
		);
		expect(
			sectionDrawingForProject("Hipokrātu iela 2, Rīga (UPB)", code),
		).toBeUndefined();
		expect(
			sectionDrawingForProject("Hipokrātu iela pagrabs", code),
		).toBeUndefined();
	}
	expect(await readSectionDrawing(project, "P-2.4")).toBeNull();
});

it("loads the three Siguldas floor build-ups for planning and WhatsApp task images", async () => {
	const project = "Siguldas iela 24, Daugavpils";
	const codes = [
		"1. stāvs uz grunts",
		"1. stāvs uz paneļiem",
		"2. stāvs uz paneļiem",
	];
	expect(readVisualSections({}, project)).toEqual(codes);
	expect(readVisualSections({}, "Siguldas iela 24")).toEqual(codes);
	expect(sectionCatalogForProject("Siguldas iela 240")).toEqual([]);
	expect(sectionDrawingForProject("Šmerļa iela 3", codes[0])).toBeUndefined();
	for (const code of codes) {
		const drawing = await readSectionDrawing(project, code);
		expect(drawing?.bytes.subarray(0, 8).toString("hex")).toBe(
			"89504e470d0a1a0a",
		);
		expect(drawing).toEqual(
			expect.objectContaining({
				code,
				sourcePage: 1,
				sourceSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
				sourcePdfUrl: expect.stringContaining("https://reect1noxp.ufs.sh/f/"),
			}),
		);
	}
	expect(await readSectionDrawing(project, "../../.env")).toBeNull();
});
