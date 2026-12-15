import {
	addDays,
	PLANNER_TIME_ZONE,
} from "@/flows/default-construction/planner/model";

export type WeatherCoordinates = { latitude: number; longitude: number };
export const WEATHER_LOCATION_ANCHOR = "weather-location";

export type SiteDayWeatherHour = {
	hour: number;
	temperatureC: number | null;
	windSpeedMs: number | null;
	precipitationMm: number | null;
};

export function isWeatherLocation(
	value?: WeatherCoordinates | null,
): value is WeatherCoordinates {
	return (
		!!value &&
		Number.isFinite(value.latitude) &&
		Number.isFinite(value.longitude) &&
		Math.abs(value.latitude) <= 90 &&
		Math.abs(value.longitude) <= 180
	);
}

export function siteWeatherMapLocation(link: string | null) {
	if (!link) return null;
	try {
		const url = new URL(link);
		const mapsHost = url.hostname === "maps.google.com";
		const mapsPath = /^\/maps(?:\/|$)/.test(url.pathname);
		const googleHost =
			url.hostname === "www.google.com" || url.hostname === "google.com";
		if (
			(!mapsHost && !(googleHost && mapsPath)) ||
			!["http:", "https:"].includes(url.protocol)
		)
			return null;
		const explicit =
			url.searchParams.get("query") ??
			url.searchParams.get("center") ??
			url.searchParams.get("q") ??
			url.searchParams.get("ll") ??
			"";
		const match =
			/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(explicit) ??
			/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?=[,/]|$)/.exec(url.pathname);
		if (!match) return null;
		const point = { latitude: Number(match[1]), longitude: Number(match[2]) };
		return isWeatherLocation(point) ? point : null;
	} catch {
		return null;
	}
}

export function projectWeatherAddress(name: string) {
	return (
		name
			.split(/\r?\n/, 1)[0]
			.replace(/(?:\s*\([^()]*\))+\s*$/, "")
			.trim() || null
	);
}

function hourlyValue(values: unknown, index: number) {
	const value = Array.isArray(values) ? values[index] : null;
	return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export async function fetchSiteWeatherDay(
	dayISO: string,
	today: string,
	location: WeatherCoordinates,
) {
	const recent = dayISO >= addDays(today, -5);
	const endpoint = recent
		? "https://api.open-meteo.com/v1/forecast"
		: "https://archive-api.open-meteo.com/v1/archive";
	const params = new URLSearchParams({
		latitude: location.latitude.toFixed(5),
		longitude: location.longitude.toFixed(5),
		start_date: dayISO,
		end_date: dayISO,
		timezone: PLANNER_TIME_ZONE,
		wind_speed_unit: "ms",
		hourly: "temperature_2m,wind_speed_10m,precipitation",
	});
	const response = await fetch(`${endpoint}?${params}`, {
		signal: AbortSignal.timeout(8_000),
		next: { revalidate: recent ? 900 : 86_400 },
	});
	if (!response.ok) throw new Error(`Open-Meteo returned ${response.status}.`);
	const payload = await response.json();
	const hourly = payload?.hourly;
	if (!Array.isArray(hourly?.time)) return [];
	const rows: SiteDayWeatherHour[] = [];
	for (const [index, timestamp] of hourly.time.entries()) {
		if (typeof timestamp !== "string" || !timestamp.startsWith(`${dayISO}T`))
			continue;
		const hour = Number(timestamp.slice(11, 13));
		if (!Number.isInteger(hour) || hour < 0 || hour > 23) continue;
		const temperatureC = hourlyValue(hourly.temperature_2m, index);
		const windSpeedMs = hourlyValue(hourly.wind_speed_10m, index);
		const precipitationMm = hourlyValue(hourly.precipitation, index);
		if (
			temperatureC !== null ||
			windSpeedMs !== null ||
			precipitationMm !== null
		)
			rows.push({ hour, temperatureC, windSpeedMs, precipitationMm });
	}
	return rows;
}
