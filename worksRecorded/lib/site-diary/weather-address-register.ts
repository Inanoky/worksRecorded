import { isWeatherLocation, type WeatherCoordinates } from "./site-day-weather";

const DATASTORE = "https://data.gov.lv/dati/api/3/action/datastore_search";
const BUILDINGS = "a510737a-18ce-400f-ad4b-04fce5228272";
const LOCALITIES = "68f1152c-0f4c-4fc3-abb3-df4b8bfea992";

type AddressRecord = {
	STD: string;
	NOSAUKUMS: string;
	VKUR_CD: number | string;
	DD_N: number | null;
	DD_E: number | null;
};

function normalizeAddress(text: string) {
	return text
		.normalize("NFC")
		.toLocaleLowerCase("lv-LV")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.replace(/(?:^| )iela(?= |$)/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function matchesAddress(query: string, name: string, area: string[]) {
	const normalizedName = normalizeAddress(name);
	if (!normalizedName) return false;
	const target = ` ${query} `;
	const contained = ` ${normalizedName} `;
	const index = target.indexOf(contained);
	if (index < 0) return false;
	const remainder =
		`${target.slice(0, index)} ${target.slice(index + contained.length)}`.trim();
	if (!remainder) return true;
	const locality = new Set(normalizeAddress(area.join(" ")).split(" "));
	return remainder.split(/\s+/).every((token) => locality.has(token));
}

function coordinates(record: AddressRecord): WeatherCoordinates | null {
	if (typeof record.DD_N !== "number" || typeof record.DD_E !== "number")
		return null;
	const location = { latitude: record.DD_N, longitude: record.DD_E };
	return isWeatherLocation(location) ? location : null;
}

async function addressRecords(
	resourceId: string,
	q: string,
	signal: AbortSignal,
) {
	const params = new URLSearchParams({
		resource_id: resourceId,
		q,
		fields: "STD,NOSAUKUMS,VKUR_CD,DD_N,DD_E",
		limit: "125",
	});
	if (resourceId === BUILDINGS)
		params.set("filters", JSON.stringify({ STATUSS: "EKS", APSTIPR: "Y" }));
	const response = await fetch(`${DATASTORE}?${params}`, {
		signal,
		next: { revalidate: 86_400 },
	});
	if (!response.ok) return [];
	const payload = await response.json();
	return payload?.success &&
		Array.isArray(payload.result?.records) &&
		!(payload.result.total > payload.result.records.length)
		? (payload.result.records as AddressRecord[])
		: [];
}

export async function weatherLocationFromAddress(address: string) {
	const q = address
		.replace(/\bHipokrātu iela\b/iu, "Hipokrāta iela")
		.replace(/\s*,\s*/g, " ")
		.replace(/\s+/g, " ");
	const query = normalizeAddress(q);
	if (!query) return null;
	const signal = AbortSignal.timeout(4_000);
	try {
		const numbered = /\d/.test(query);
		const streetAddress =
			/(?:^|\s)(iela|gatve|prospekts|aleja|ceļš|laukums|bulvāris|dambis|šoseja|skvērs)(?=\s|$)/iu.test(
				q,
			);
		const resourceId = numbered || streetAddress ? BUILDINGS : LOCALITIES;
		const records = await addressRecords(resourceId, q, signal);
		const exact: WeatherCoordinates[] = [];
		const streetPoints = new Map<
			AddressRecord["VKUR_CD"],
			WeatherCoordinates[]
		>();
		for (const record of records) {
			if (typeof record.STD !== "string") continue;
			const location = coordinates(record);
			if (!location) continue;
			const [name, ...area] = record.STD.split(",");
			if (matchesAddress(query, name, area)) {
				exact.push(location);
				continue;
			}
			if (
				resourceId !== BUILDINGS ||
				numbered ||
				!record.NOSAUKUMS ||
				!record.VKUR_CD
			)
				continue;
			const house = ` ${record.NOSAUKUMS}`;
			if (
				!name.endsWith(house) ||
				!matchesAddress(query, name.slice(0, -house.length), area)
			)
				continue;
			const locations = streetPoints.get(record.VKUR_CD) ?? [];
			locations.push(location);
			streetPoints.set(record.VKUR_CD, locations);
		}
		if (exact.length) return exact.length === 1 ? exact[0] : null;
		if (streetPoints.size !== 1) return null;
		const points = [...streetPoints.values()][0];
		return {
			latitude:
				points.reduce((sum, point) => sum + point.latitude, 0) / points.length,
			longitude:
				points.reduce((sum, point) => sum + point.longitude, 0) / points.length,
		};
	} catch {
		return null;
	}
}
