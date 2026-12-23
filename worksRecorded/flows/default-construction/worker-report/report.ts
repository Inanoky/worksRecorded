import polygonClipping, { type MultiPolygon } from "polygon-clipping";
import { measuredPlanningArea, roundedArea } from "../visual/drawing-scale";
import { isSimplePolygon, polygonArea } from "../visual/model";

export type Point = { x: number; y: number };
export type Zone = Point[][];
export type Floor = {
	label: string;
	width: number;
	height: number;
	scale: number;
	image: string;
};

export const workTypes = [
	"Estrich",
	"ThermoWhite",
	"Smilts",
	"XPS",
	"Plēve / hidroizolācija",
	"PEPI Trafo",
	"Papilddarbi",
] as const;
export type Work = (typeof workTypes)[number];
export type WorkEntry = {
	work: Work;
	thickness: string;
	material: string;
	description?: string;
};
export type ReportFields = {
	date: string;
	works: WorkEntry[];
	notes: string;
};
export type Catalog = {
	workers: string[];
	projects: { id: string; name: string; hasPlans: boolean }[];
	initialSite: string;
	until: number;
};
export type TileLevel = { width: number; height: number };
export type Plan = Omit<Floor, "image"> & {
	key: string;
	levels: TileLevel[];
	reason?: string;
};
export const TEST_GROUP = "Limeni API test";
export const materialFor = (type: Work) =>
	type === "Estrich" ? "Cements" : type === "ThermoWhite" ? "Līme" : null;
export const lv = (value: number) =>
	value.toLocaleString("lv-LV", { maximumFractionDigits: 2 });
export const displayDate = (date: string) =>
	date.split("-").reverse().join(".");
export const today = () =>
	new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Riga" }).format(
		new Date(),
	);

export type AmountRule = {
	label: string;
	required: boolean;
	minimum: number;
};
export function amountRules(type: Work, works: WorkEntry[]) {
	const requireBags =
		type === "Estrich" || type === "ThermoWhite" || type === "XPS";
	const film = type === "Plēve / hidroizolācija";
	const requireMaterial =
		requireBags || (film && works.some((entry) => entry.work === "Estrich"));
	return {
		thickness: {
			label: "Biezums (mm)",
			required: requireBags || type === "Smilts",
			minimum: 0.01,
		},
		material: {
			label: film
				? "Izlietotā plēve (m²)"
				: `${materialFor(type) ?? "Materiāls"} (maisi)`,
			required: requireMaterial,
			minimum: requireMaterial ? 0.01 : 0,
		},
	};
}
export function amountError(value: string, rule: AmountRule) {
	if (!value) return rule.required ? "Aizpildiet šo lauku." : "";
	if (!/^\d{1,5}(?:[.,]\d{1,2})?$/.test(value))
		return "Ievadiet derīgu skaitli.";
	if (Number(value.replace(",", ".")) < rule.minimum)
		return "Ievadiet skaitli virs 0.";
	return "";
}
export const descriptionLimit = 300;
export function descriptionError(value = "") {
	if (!value.trim()) return "Aprakstiet paveikto darbu.";
	if (value.length > descriptionLimit)
		return `Aprakstā drīkst būt līdz ${descriptionLimit} rakstzīmēm.`;
	return "";
}
export function validateFields(fields: ReportFields) {
	const date = new Date(fields.date);
	const { works } = fields;
	return Boolean(
		/^\d{4}-\d{2}-\d{2}$/.test(fields.date) &&
			Number.isFinite(date.getTime()) &&
			date.toISOString().slice(0, 10) === fields.date &&
			fields.date <= today() &&
			fields.notes.length <= 300 &&
			works.length > 0 &&
			new Set(works.map((entry) => entry.work)).size === works.length &&
			works.every(({ work, thickness, material, description }) => {
				const rules = amountRules(work, works);
				return (
					!amountError(thickness, rules.thickness) &&
					!amountError(material, rules.material) &&
					(work !== "Papilddarbi" || !descriptionError(description))
				);
			}),
	);
}
export function measure(floor: Floor, zones: Zone) {
	if (
		!zones.length ||
		!(floor.width > 0 && floor.height > 0 && floor.scale > 0)
	)
		return null;
	const area = measuredPlanningArea(
		zones.map((polygon, i) => ({ polygon, id: String(i), page: 1 })),
		{ 1: { width: floor.width, height: floor.height, scales: [floor.scale] } },
		{},
	);
	return area && Number.isFinite(area) && roundedArea(area) > 0
		? roundedArea(area)
		: null;
}
export function validateZone(
	floor: Floor,
	points: Point[],
	planned: Zone = [],
) {
	const fail = (error: string) => ({
		zones: [] as Zone,
		area: null,
		clipped: false,
		error,
	});
	if (points.length < 3) return fail("Atzīmējiet vismaz trīs stūrus.");
	if (points.some(({ x, y }) => !(x >= 0 && y >= 0 && x <= 1 && y <= 1)))
		return fail("Punktiem jāatrodas rasējumā.");
	if (!isSimplePolygon(points))
		return fail("Līnijas krustojas. Pārvietojiet stūri.");
	const original = measure(floor, [points]);
	if (!original) return fail("Zona ir pārāk maza.");
	let zones = [points];
	if (planned.length) {
		const toMulti = (zones: Zone): MultiPolygon =>
			zones.map((p) => [p.map(({ x, y }) => [x, y])]);
		try {
			const clipped = polygonClipping.intersection(
				toMulti([points]),
				toMulti(planned),
			);
			if (clipped.some((p) => p.length > 1))
				return fail("Atzīmējiet zonu bez iekšējiem izgriezumiem.");
			zones = clipped
				.map(([ring]) => ring.slice(0, -1).map(([x, y]) => ({ x, y })))
				.filter((p) => p.length >= 3 && polygonArea(p) > 0);
		} catch {
			return fail("Neizdevās aprēķināt platību. Pielāgojiet stūrus.");
		}
	}
	const area = measure(floor, zones);
	if (!area) return fail("Iezīmējiet daļu plānotās zonas.");
	return { zones, area, clipped: original !== area, error: "" };
}

function workCaption(
	{ work, thickness, material, description }: WorkEntry,
	area: number,
) {
	const quantity = Number(material.replace(",", "."));
	const unit =
		work === "Plēve / hidroizolācija"
			? "m²"
			: quantity === 1
				? "maiss"
				: "maisi";
	return [
		`*${work} · ${lv(area)} m²*`,
		work === "Papilddarbi" && description?.trim()
			? `Darba apraksts · ${description.trim()}`
			: "",
		thickness ? `Biezums ${thickness.replace(".", ",")} mm` : "",
		material
			? `${materialFor(work) ?? "Materiāls"} · ${lv(quantity)} ${unit}`
			: "",
	]
		.filter(Boolean)
		.join("\n");
}

export function caption(
	data: { site: string; worker: string },
	floor: Floor,
	fields: ReportFields,
	area: number,
) {
	const header = [
		`*${data.site}*`,
		floor.label,
		`${data.worker} · ${displayDate(fields.date)}`,
	].join("\n");
	return [
		header,
		...fields.works.map((entry) => workCaption(entry, area)),
		fields.notes.trim(),
	]
		.filter(Boolean)
		.join("\n\n");
}
export type Frame = { x: number; y: number; width: number; height: number };
export const clamp = (n: number, min: number, max: number) =>
	Math.max(min, Math.min(n, max));
export function constrain(f: Floor, frame: Frame): Frame {
	const limit = (v: number, span: number, side: number) =>
		span >= side ? (side - span) / 2 : clamp(v, 0, side - span);
	return {
		...frame,
		x: limit(frame.x, frame.width, f.width),
		y: limit(frame.y, frame.height, f.height),
	};
}
export function zoneFrame(
	f: Floor,
	zones: Zone,
	aspect: number,
	pad = 1.34,
): Frame {
	const pts = zones.flat();
	const xs = pts.map((p) => p.x * f.width),
		ys = pts.map((p) => p.y * f.height);
	const l = pts.length ? Math.min(...xs) : 0,
		r = pts.length ? Math.max(...xs) : f.width;
	const t = pts.length ? Math.min(...ys) : 0,
		b = pts.length ? Math.max(...ys) : f.height;
	const width = Math.min(
		Math.max(f.width, f.height * aspect),
		Math.max(r - l, (b - t) * aspect, f.width / 30) * (pts.length ? pad : 1),
	);
	return constrain(f, {
		x: (r + l - width) / 2,
		y: (b + t - width / aspect) / 2,
		width,
		height: width / aspect,
	});
}
export function camera(
	f: Floor,
	at: Frame,
	from: Point,
	to: Point,
	ratio: number,
) {
	const width = clamp(
		at.width / ratio,
		f.width / 32,
		Math.max(f.width, (f.height * at.width) / at.height),
	);
	const height = (width * at.height) / at.width;
	return constrain(f, {
		width,
		height,
		x: at.x + from.x * at.width - to.x * width,
		y: at.y + from.y * at.height - to.y * height,
	});
}
export function planPoint(f: Floor, view: Frame, point: Point) {
	return {
		x: (view.x + point.x * view.width) / f.width,
		y: (view.y + point.y * view.height) / f.height,
	};
}
export function viewPoint(f: Floor, view: Frame, point: Point) {
	return {
		x: (point.x * f.width - view.x) / view.width,
		y: (point.y * f.height - view.y) / view.height,
	};
}
