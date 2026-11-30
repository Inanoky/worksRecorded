"use server";
import { bisActionResult } from "@/lib/bis/action-result";

import { bisClient } from "@/lib/bis/client";
import type { BisDiaryReferences } from "@/lib/bis/diary-references";
import {
	mapBisDiaryReferences,
	performedWorkReferences,
} from "@/lib/bis/diary-references";

const cache = new Map<
	string,
	{ expires: number; promise: Promise<BisDiaryReferences> }
>();

export async function getBisDiaryReferences(
	siteId: string,
	refresh = false,
): Promise<BisDiaryReferences> {
	const client = await bisClient(siteId);
	const round = client.site.bisConstructionRoundId;
	const scope = JSON.stringify([
		client.userId,
		client.base,
		siteId,
		client.bisCaseId,
		round,
	]);
	const current = cache.get(scope);
	if (!refresh && current && current.expires > Date.now())
		return current.promise;
	const promise = Promise.all([
		client.list("project"),
		client.list("estimate_positions"),
		client.list(
			"/bisp/api/portal/classifiers?filter[typ_eq]=character_measures",
		),
	]).then(([drawings, estimates, measurements]) =>
		mapBisDiaryReferences(scope, round, drawings, estimates, measurements),
	);
	cache.set(scope, { expires: Date.now() + 10 * 60_000, promise });
	if (cache.size > 100) cache.delete(cache.keys().next().value!);
	try {
		return await promise;
	} catch (error) {
		if (cache.get(scope)?.promise === promise) cache.delete(scope);
		throw error;
	}
}

export async function validateBisDiaryReferences(
	siteId: string,
	selection: {
		projectDocumentIds?: string[];
		estimatePositionId?: string | null;
	},
) {
	return performedWorkReferences(
		await getBisDiaryReferences(siteId),
		selection,
	);
}

export async function loadBisDiaryReferenceOptions(
	siteId: string,
	refresh = false,
) {
	return bisActionResult(() => getBisDiaryReferences(siteId, refresh));
}
