import "server-only";

import type { NextResponse } from "next/server";
import { z } from "zod";
import {
	ensureUserBisAccessToken,
	fetchBisAvailableCases,
	fetchBisCaseConstructionRounds,
	isBisHostedAuthorizationEnabled,
} from "@/server/actions/BIS/service";
import { cookieOptions, readCookie } from "./bis-oauth";

export const demoBisSelectionId = z.string().regex(/^[1-9]\d{0,14}$/);
const selectionSchema = z.object({
	userId: z.string(),
	caseId: demoBisSelectionId.optional(),
	roundId: demoBisSelectionId.optional(),
});

type Selection = z.infer<typeof selectionSchema>;
const selectionCookie = "ozolu_bis_live_selection";
const selectionMaxAge = 60 * 60 * 24 * 7;

export function canAuthorizeProductionDemoBis() {
	return Boolean(
		process.env.BIS_CLIENT_ID?.trim() &&
			process.env.BIS_CLIENT_SECRET?.trim() &&
			isBisHostedAuthorizationEnabled(),
	);
}

export function setProductionDemoBisSelection(
	response: NextResponse,
	request: Request,
	selection?: Selection,
) {
	response.cookies.set(
		selectionCookie,
		selection ? JSON.stringify(selection) : "",
		cookieOptions(request, selection ? selectionMaxAge : 0),
	);
	return response;
}

export async function getProductionDemoBisConnection(
	request: Request,
	userId: string,
) {
	const cookie = readCookie(request, selectionCookie);
	if (!cookie || cookie.length > 1024) return null;
	let selection: Selection;
	try {
		selection = selectionSchema.parse(JSON.parse(cookie));
	} catch {
		return null;
	}
	if (selection.userId !== userId) return null;
	const token = (await ensureUserBisAccessToken(userId))?.accessToken;
	if (!token) return null;
	return {
		accessToken: token,
		caseId: selection.caseId,
		roundId: selection.roundId,
		listCases: () => fetchBisAvailableCases(token),
		listRounds: (caseId: string) =>
			fetchBisCaseConstructionRounds(token, caseId),
		save: (response: NextResponse, caseId: string, roundId?: string) =>
			setProductionDemoBisSelection(response, request, {
				userId,
				caseId,
				roundId,
			}),
	};
}
