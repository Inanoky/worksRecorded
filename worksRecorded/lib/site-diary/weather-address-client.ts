import { importLibrary, setOptions } from "@googlemaps/js-api-loader";
import type { WeatherCoordinates } from "./site-day-weather";

export async function geocodeWeatherAddress(
	address: string,
): Promise<WeatherCoordinates | null> {
	const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
	if (!apiKey) return null;
	setOptions({ key: apiKey, v: "weekly" });
	const { Geocoder } = (await importLibrary(
		"geocoding",
	)) as google.maps.GeocodingLibrary;
	const { results } = await new Geocoder().geocode({
		address,
		componentRestrictions: { country: "LV" },
	});
	const [match, ...alternatives] = results.filter(
		(result) =>
			!result.partial_match &&
			result.address_components.some((component) =>
				component.types.includes("street_number"),
			),
	);
	if (!match || alternatives.length) return null;
	const point = match.geometry.location;
	return { latitude: point.lat(), longitude: point.lng() };
}
