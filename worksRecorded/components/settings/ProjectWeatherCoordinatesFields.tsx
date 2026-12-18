"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import {
	WEATHER_LOCATION_ANCHOR,
	type WeatherCoordinates,
} from "@/lib/site-diary/site-day-weather";

export function ProjectWeatherCoordinatesFields({
	coordinates,
	disabled,
	latvian,
}: {
	coordinates: WeatherCoordinates | null;
	disabled: boolean;
	latvian: boolean;
}) {
	const id = useId();
	const [latitude, setLatitude] = useState(String(coordinates?.latitude ?? ""));
	const [longitude, setLongitude] = useState(
		String(coordinates?.longitude ?? ""),
	);

	return (
		<fieldset id={WEATHER_LOCATION_ANCHOR} className="grid scroll-mt-24 gap-2">
			<legend className="mb-1 text-sm font-medium">
				{latvian
					? "Projekta koordinātas laikapstākļiem"
					: "Project coordinates for weather"}
			</legend>
			<p className="text-xs text-muted-foreground">
				{latvian
					? "Uzzīmējiet teritoriju kartē, lai aizpildītu koordinātas, vai norādiet tās ar roku."
					: "Draw the site area on the map or enter the coordinates manually."}
			</p>
			<div className="grid gap-3 sm:grid-cols-2">
				<label htmlFor={`${id}-latitude`} className="grid gap-1 text-sm">
					{latvian ? "Platums" : "Latitude"}
					<Input
						id={`${id}-latitude`}
						name="weatherLatitude"
						inputMode="decimal"
						maxLength={24}
						value={latitude}
						disabled={disabled}
						onChange={(event) => setLatitude(event.target.value)}
					/>
				</label>
				<label htmlFor={`${id}-longitude`} className="grid gap-1 text-sm">
					{latvian ? "Garums" : "Longitude"}
					<Input
						id={`${id}-longitude`}
						name="weatherLongitude"
						inputMode="decimal"
						maxLength={24}
						value={longitude}
						disabled={disabled}
						onChange={(event) => setLongitude(event.target.value)}
					/>
				</label>
			</div>
		</fieldset>
	);
}
