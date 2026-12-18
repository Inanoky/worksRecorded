import {
	fetchSiteWeatherDay,
	projectWeatherAddress,
	siteWeatherMapLocation,
} from "./site-day-weather";
import { weatherLocationFromAddress } from "./weather-address-register";

const location = { latitude: 56.95, longitude: 24.1 };
const originalFetch = globalThis.fetch;
const weatherFetch = jest.fn();

beforeEach(() => {
	weatherFetch.mockReset();
	globalThis.fetch = weatherFetch;
});

afterEach(() => {
	globalThis.fetch = originalFetch;
});

it.each([
	["2026-11-27", "api.open-meteo.com"],
	["2026-10-27", "archive-api.open-meteo.com"],
])(
	"uses the right Open-Meteo endpoint for %s and shows local hours in m/s",
	async (day, host) => {
		weatherFetch.mockResolvedValue({
			ok: true,
			json: async () => ({
				hourly: {
					time: [
						`${day}T00:00`,
						`${day}T01:00`,
						`${day}T02:00`,
						"2026-01-01T04:00",
					],
					temperature_2m: [0, null, 4, 7],
					wind_speed_10m: [3.1, null, null, 5],
					precipitation: [0, null, 0.2, 2],
				},
			}),
		});
		expect(await fetchSiteWeatherDay(day, "2026-11-28", location)).toEqual([
			{ hour: 0, temperatureC: 0, windSpeedMs: 3.1, precipitationMm: 0 },
			{ hour: 2, temperatureC: 4, windSpeedMs: null, precipitationMm: 0.2 },
		]);
		const request = new URL(weatherFetch.mock.calls[0][0]);
		expect(request.hostname).toBe(host);
		expect(request.searchParams.get("start_date")).toBe(day);
		expect(request.searchParams.get("end_date")).toBe(day);
		expect(request.searchParams.get("timezone")).toBe("Europe/Riga");
		expect(request.searchParams.get("wind_speed_unit")).toBe("ms");
	},
);

it("uses the project title as the address and reads stored coordinate links", () => {
	expect(projectWeatherAddress("Hipokrātu iela 2, Rīga (UPB)")).toBe(
		"Hipokrātu iela 2, Rīga",
	);
	expect(projectWeatherAddress("Šmerļa iela 3 (Līmeni)")).toBe("Šmerļa iela 3");
	expect(projectWeatherAddress("Raudas iela, Tukums")).toBe(
		"Raudas iela, Tukums",
	);
	expect(projectWeatherAddress("  ")).toBeNull();
	expect(
		siteWeatherMapLocation("https://www.google.com/maps/@56.95,24.1,18z"),
	).toEqual(location);
	expect(
		siteWeatherMapLocation("https://www.google.com/maps/@200,24.1,18z"),
	).toBeNull();
});

it.each([
	"https://www.google.com/maps/search/?api=1&query=56.95%2C24.1",
	"https://www.google.com/maps/@?api=1&map_action=map&center=56.95%2C24.1",
	"https://maps.google.com/?q=56.95,24.1",
	"https://maps.google.com/maps?ll=56.95,24.1&z=18",
])("reads explicit coordinates from the Google Maps link %s", (url) => {
	expect(siteWeatherMapLocation(url)).toEqual(location);
});

it.each([
	"https://www.google.com/maps/search/?api=1&query=Rīga",
	"https://www.google.com/maps/search/?api=1&query=56.95,190",
	"https://www.google.com/maps/@56.95,24.1example",
	"https://maps.example.com/maps/@56.95,24.1,18z",
])("ignores links without valid coordinates from Google Maps: %s", (url) => {
	expect(siteWeatherMapLocation(url)).toBeNull();
});

it.each([
	"https://www.openstreetmap.org/?mlat=56.95&mlon=24.1#map=17/57.2/23.95",
	"https://www.openstreetmap.org/#map=18/56.95/24.1",
	"https://openstreetmap.org/?mlat=56.95&mlon=24.1",
])("reads stored OpenStreetMap project coordinates from %s", (url) => {
	expect(siteWeatherMapLocation(url)).toEqual(location);
});

it.each([
	"https://www.openstreetmap.org/#map=18/56.95/185",
	"https://www.openstreetmap.org/?mlat=56.95&mlon=",
	"https://openstreetmap.org.example.com/#map=18/56.95/24.1",
])("rejects invalid or unrelated OpenStreetMap coordinate links %s", (url) => {
	expect(siteWeatherMapLocation(url)).toBeNull();
});

function registryResponse(records: object[]) {
	weatherFetch.mockResolvedValue({
		ok: true,
		json: async () => ({
			success: true,
			result: { records, total: records.length },
		}),
	});
}

it("resolves the exact building from the register instead of a neighboring house or block", async () => {
	registryResponse([
		{ STD: "Šmerļa iela 13, Rīga, LV-1006", DD_N: 56.97, DD_E: 24.22 },
		{ STD: "Šmerļa iela 3 k-10, Rīga, LV-1006", DD_N: 56.98, DD_E: 24.21 },
		{ STD: "Šmerļa iela 3, Rīga, LV-1006", DD_N: 56.979963, DD_E: 24.20962 },
	]);
	await expect(weatherLocationFromAddress("Šmerļa iela 3")).resolves.toEqual({
		latitude: 56.979963,
		longitude: 24.20962,
	});
	const request = new URL(weatherFetch.mock.calls[0][0]);
	expect(request.hostname).toBe("data.gov.lv");
	expect(request.searchParams.get("q")).toBe("Šmerļa iela 3");
});

it("uses the buildings on the named street in the requested town and rejects ambiguous streets", async () => {
	registryResponse([
		{
			STD: "Raudas iela 10, Tukums, Tukuma nov., LV-3101",
			NOSAUKUMS: "10",
			VKUR_CD: 1,
			DD_N: 56.96,
			DD_E: 23.15,
		},
		{
			STD: "Raudas iela 12B, Tukums, Tukuma nov., LV-3101",
			NOSAUKUMS: "12B",
			VKUR_CD: 1,
			DD_N: 56.98,
			DD_E: 23.16,
		},
		{
			STD: "Raudas iela 14, Rīga, LV-1002",
			NOSAUKUMS: "14",
			VKUR_CD: 2,
			DD_N: 56.95,
			DD_E: 24.1,
		},
	]);
	const point = await weatherLocationFromAddress("Raudas iela, Tukums");
	expect(point?.latitude).toBeCloseTo(56.97, 5);
	expect(point?.longitude).toBeCloseTo(23.155, 5);
	await expect(weatherLocationFromAddress("Raudas iela")).resolves.toBeNull();
});
