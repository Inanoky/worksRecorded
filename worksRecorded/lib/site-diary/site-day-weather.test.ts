import {
	fetchSiteWeatherDay,
	projectWeatherAddress,
	siteWeatherMapLocation,
} from "./site-day-weather";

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

it("uses the configured street address or the project title and reads stored coordinate links", () => {
	expect(projectWeatherAddress("UPB", "Hipokrātu iela 2, Rīga")).toBe(
		"Hipokrātu iela 2, Rīga",
	);
	expect(projectWeatherAddress("Šmerļa iela 3 (Limeni)", "Būvdarbi")).toBe(
		"Šmerļa iela 3",
	);
	expect(projectWeatherAddress("Raudas iela, Tukums", "Grīdas")).toBeNull();
	expect(
		siteWeatherMapLocation("https://www.google.com/maps/@56.95,24.1,18z"),
	).toEqual(location);
	expect(
		siteWeatherMapLocation("https://www.google.com/maps/@200,24.1,18z"),
	).toBeNull();
});
