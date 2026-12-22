import {
	camera,
	caption,
	type Floor,
	measure,
	planPoint,
	TEST_GROUP,
	validateFields,
	validateZone,
	viewPoint,
	zoneFrame,
} from "./report";

const floor: Floor = {
	label: "2. stāvs",
	width: 720,
	height: 720,
	scale: 100,
	image: "",
};
const triangle = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 0, y: 1 },
];
const square = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 1, y: 1 },
	{ x: 0, y: 1 },
];
const fields = {
	date: "2026-01-21",
	thickness: "65",
	bags: "48",
	notes: "Darbs pabeigts.",
};
const sample = {
	site: "Projekts",
	worker: "Testa darbinieks",
};
it("measures normalized PDF points with the saved scale, including overlapping zones once", () => {
	expect(measure(floor, [triangle])).toBe(322.58);
	expect(measure(floor, [square, triangle])).toBe(645.16);
	expect(measure({ ...floor, scale: 50 }, [square])).toBe(161.29);
	expect(measure({ ...floor, scale: 0 }, [triangle])).toBeNull();
});
it("clips partial work to the planned area without changing the saved polygon", () => {
	const copy = JSON.stringify(triangle);
	expect(validateZone(floor, square, [triangle])).toMatchObject({
		area: 322.58,
		clipped: true,
	});
	expect(validateZone(floor, square)).toMatchObject({
		area: 645.16,
		clipped: false,
	});
	expect(JSON.stringify(triangle)).toBe(copy);
});
it("blocks an empty, invalid, crossed or out-of-task shape", () => {
	for (const shape of [
		[],
		[triangle[0]],
		[square[0], square[2], square[1], square[3]],
		[{ x: -1, y: 0 }, ...triangle],
	]) {
		expect(validateZone(floor, shape).area).toBeNull();
	}
	expect(
		validateZone(
			floor,
			[
				{ x: 1, y: 1 },
				{ x: 1, y: 0.7 },
				{ x: 0.7, y: 1 },
			],
			[triangle],
		).area,
	).toBeNull();
});
it("keeps pinch and pan in drawing coordinates", () => {
	const initial = zoneFrame(floor, [], 0.93),
		at = { x: 0.4, y: 0.4 },
		to = { x: 0.6, y: 0.48 };
	const view = camera(floor, initial, at, to, 2);
	const p = planPoint(floor, initial, at);
	expect(viewPoint(floor, view, p).x).toBeCloseTo(to.x);
	expect(viewPoint(floor, view, p).y).toBeCloseTo(to.y);
	expect(planPoint(floor, view, to).x).toBeCloseTo(p.x);
});
it("labels messages as tests and includes actual area and the selected work material", () => {
	const message = caption(sample, floor, "ThermoWhite", fields, 42.01);
	expect(TEST_GROUP).toBe("Limeni API test");
	for (const value of [
		"TESTS",
		"Testa darbinieks",
		"21.01.2026",
		"Projekts · 2. stāvs",
		"ThermoWhite · 42,01 m²",
		"Līme · 48 maisi",
		"Darbs pabeigts.",
	])
		expect(message).toContain(value);
	expect(message).not.toContain("Cements");
});
it("accepts local decimal input and rejects missing quantities and future reports", () => {
	expect(validateFields({ ...fields, thickness: "63,5", bags: "0" })).toBe(
		true,
	);
	for (const invalid of [
		{ date: "2999-12-01" },
		{ thickness: "0" },
		{ bags: "-2" },
		{ bags: "" },
		{ thickness: "a" },
	])
		expect(validateFields({ ...fields, ...invalid })).toBe(false);
});
it("keeps generic bag counts optional and rejects nonnumeric quantities", () => {
	const generic = { ...fields, bags: "", thickness: "" };
	expect(validateFields(generic, "XPS")).toBe(true);
	expect(caption(sample, floor, "XPS", generic, 56)).not.toContain("Materiāls");
	expect(validateFields({ ...generic, bags: "-1" }, "XPS")).toBe(false);
	expect(validateFields({ ...generic, bags: "abc" }, "XPS")).toBe(false);
	expect(
		caption(sample, floor, "XPS", { ...generic, bags: "1" }, 56),
	).toContain("Materiāls · 1 maiss");
});
