import "server-only";

import { normalizeForma2QuantityUnit } from "@/flows/default-construction/lib/forma2-quantities";
import {
	type ClientAdditionalWork,
	clientAdditionalWorksSchema,
} from "./client-additional-report";
import { translateClientReportTexts } from "./client-report-translation";
import type { ClientReportLanguage } from "./client-weekly-report";

function translatedUnit(unit: string, language: ClientReportLanguage) {
	const key = normalizeForma2QuantityUnit(unit);
	if (["gab", "st", "styck", "stycken", "piece", "pieces"].includes(key))
		return language === "sv" ? "st" : "pcs";
	if (["komplekts", "komplekti", "set", "sets", "sats", "satser"].includes(key))
		return language === "sv" ? "sats" : "set";
	if (["package", "paket", "iepakojums"].includes(key))
		return language === "sv" ? "paket" : "package";
	if (["project", "projekt", "projekts"].includes(key))
		return language === "sv" ? "projekt" : "project";
	if (["diena", "dienas", "day", "days", "dag", "dagar"].includes(key))
		return language === "sv" ? "dag" : "day";
	if (["lift", "lifts", "lyft"].includes(key))
		return language === "sv" ? "lyft" : "lifts";
	if (key === "m2") return "m²";
	if (key === "m3") return "m³";
	return unit;
}

export async function translateClientAdditionalWorks(
	input: ClientAdditionalWork[],
	language: ClientReportLanguage,
	transport?: Parameters<typeof translateClientReportTexts>[2],
) {
	const works = clientAdditionalWorksSchema.parse(input);
	const uniqueTexts = [
		...new Set(
			works
				.flatMap((work) => [
					work.name,
					...work.entries.flatMap((entry) => [
						entry.location,
						entry.description,
					]),
				])
				.filter(Boolean),
		),
	];
	const batches: Array<Array<{ key: string; text: string }>> = [];
	let length = 0;
	for (const [index, text] of uniqueTexts.entries()) {
		if (
			!batches.length ||
			length + text.length > 10_000 ||
			batches[batches.length - 1].length >= 120
		) {
			batches.push([]);
			length = 0;
		}
		batches[batches.length - 1].push({ key: String(index), text });
		length += text.length;
	}
	const translated = new Map<string, string>();
	for (let index = 0; index < batches.length; index += 3) {
		const results = await Promise.all(
			batches
				.slice(index, index + 3)
				.map((batch) => translateClientReportTexts(language, batch, transport)),
		);
		for (const item of results.flat())
			translated.set(uniqueTexts[Number(item.key)], item.text);
	}
	const translate = (text: string) => translated.get(text) ?? text;
	return clientAdditionalWorksSchema.parse(
		works.map((work) => ({
			...work,
			name: translate(work.name),
			unit: translatedUnit(work.unit, language),
			entries: work.entries.map((entry) => ({
				...entry,
				location: translate(entry.location),
				description: translate(entry.description),
			})),
		})),
	);
}
