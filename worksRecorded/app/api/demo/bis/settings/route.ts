import { NextResponse } from "next/server";
import { z } from "zod";
import type { DemoBisSettings } from "@/flows/demo/bis-settings";
import {
	DemoBisError,
	listTestHouseCases,
	listTestHouseRounds,
	testBisPortal,
} from "@/flows/demo/server/bis";
import {
	clearDemoBisConnection,
	demoBisAccess,
	demoBisNeedsRefresh,
	demoBisOAuthConfig,
	demoPrivateHeaders,
	readDemoBisConnection,
	refreshDemoBisConnection,
	usesProductionDemoBis,
	writeDemoBisConnection,
} from "@/flows/demo/server/bis-oauth";
import {
	canAuthorizeProductionDemoBis,
	demoBisSelectionId,
	getProductionDemoBisConnection,
	setProductionDemoBisSelection,
} from "@/flows/demo/server/production-bis";

const update = z.discriminatedUnion("operation", [
	z.object({ operation: z.literal("disconnect") }).strict(),
	z
		.object({ operation: z.literal("selectCase"), id: demoBisSelectionId })
		.strict(),
	z
		.object({ operation: z.literal("selectRound"), id: demoBisSelectionId })
		.strict(),
]);
const json = (body: unknown, status = 200) =>
	NextResponse.json(body, { status, headers: demoPrivateHeaders });
const denied = () => json({ error: "Nepieciešama piekļuve Ozolu BIS." }, 403);

type SettingsConnection = {
	caseId?: string;
	roundId?: string;
	listCases: () => Promise<DemoBisSettings["cases"]>;
	listRounds: (caseId: string) => Promise<DemoBisSettings["rounds"]>;
	save: (
		response: NextResponse,
		caseId: string,
		roundId?: string,
	) => NextResponse;
	persistRefresh?: (response: NextResponse) => NextResponse;
};

async function getConnection(
	request: Request,
	userId: string,
	production: boolean,
): Promise<SettingsConnection | null> {
	if (production) return getProductionDemoBisConnection(request, userId);
	const config = demoBisOAuthConfig(new URL(request.url).origin);
	const connection = readDemoBisConnection(request, userId, config);
	if (!config || !connection) return null;
	const current = demoBisNeedsRefresh(connection)
		? await refreshDemoBisConnection(config, connection)
		: connection;
	const portal = testBisPortal(current.accessToken);
	return {
		caseId: current.caseId,
		roundId: current.roundId,
		listCases: () => listTestHouseCases(portal),
		listRounds: (caseId) => listTestHouseRounds(portal, caseId),
		save: (response, caseId, roundId) =>
			writeDemoBisConnection(response, request, config, {
				...current,
				caseId,
				roundId,
			}),
		persistRefresh:
			current === connection
				? undefined
				: (response) =>
						writeDemoBisConnection(response, request, config, current),
	};
}

export async function GET(request: Request) {
	const session = await demoBisAccess();
	const production = usesProductionDemoBis();
	const data: DemoBisSettings = {
		access: session.access,
		environment: production ? "production" : "test",
		canAuthorize: false,
		connected: false,
		selectedCase: null,
		selectedRound: null,
		cases: [],
		rounds: [],
	};
	if (session.access !== "admin") return json(data);
	data.canAuthorize = production
		? canAuthorizeProductionDemoBis()
		: Boolean(demoBisOAuthConfig(new URL(request.url).origin));
	if (!data.canAuthorize) return json(data);
	let connection: SettingsConnection | null = null;
	try {
		connection = await getConnection(request, session.userId, production);
		if (!connection) return json(data);
		data.connected = true;
		data.cases = await connection.listCases();
		data.selectedCase =
			data.cases.find((option) => option.id === connection?.caseId) ?? null;
		if (data.selectedCase) {
			data.rounds = await connection.listRounds(data.selectedCase.id);
			data.selectedRound =
				data.rounds.find((option) => option.id === connection?.roundId) ?? null;
			if (production && !connection.roundId && data.rounds.length === 0)
				data.message =
					"BIS lietai nav būvniecības kārtu. Ierakstus var sūtīt uz lietas kopējo žurnālu.";
		}
		if (!production && data.cases.length === 0)
			data.message = "Šim BIS kontam nav pieejama projekta būvniecības lieta.";
	} catch (error) {
		data.message =
			error instanceof DemoBisError
				? error.message
				: "Neizdevās ielādēt BIS datus. Mēģiniet vēlreiz.";
	}
	const response = json(data);
	return connection?.persistRefresh?.(response) ?? response;
}

export async function POST(request: Request) {
	const { origin } = new URL(request.url);
	if (request.headers.get("origin") !== origin) return denied();
	const session = await demoBisAccess();
	if (session.access !== "admin") return denied();
	const production = usesProductionDemoBis();
	const input = update.safeParse(await request.json().catch(() => null));
	if (!input.success)
		return json({ error: "Pārbaudiet BIS iestatījumus." }, 400);
	if (input.data.operation === "disconnect")
		return production
			? setProductionDemoBisSelection(json({ ok: true }), request)
			: clearDemoBisConnection(json({ ok: true }), request);
	try {
		const connection = await getConnection(request, session.userId, production);
		if (!connection) return json({ error: "Vispirms pieslēdziet BIS." }, 401);
		const cases = await connection.listCases();
		const selected = cases.find((item) => item.id === connection.caseId);
		if (input.data.operation === "selectCase") {
			const caseId = input.data.id;
			if (selected && selected.id !== caseId)
				return json(
					{ error: "BIS lieta jau ir piesaistīta šim savienojumam." },
					409,
				);
			if (!cases.some((item) => item.id === caseId))
				return json({ error: "Izvēlētā BIS lieta nav pieejama." }, 422);
			return connection.save(
				json({ ok: true }),
				caseId,
				connection.caseId === caseId ? connection.roundId : undefined,
			);
		}
		if (!selected)
			return json({ error: "Vispirms izvēlieties BIS lietu." }, 422);
		const rounds = await connection.listRounds(selected.id);
		const roundId = input.data.id;
		if (!rounds.some((item) => item.id === roundId))
			return json(
				{ error: "Izvēlētā būvdarbu kārta BIS lietā nav pieejama." },
				422,
			);
		return connection.save(json({ ok: true }), selected.id, roundId);
	} catch (error) {
		return json(
			{
				error:
					error instanceof DemoBisError
						? error.message
						: "BIS iestatījumus neizdevās saglabāt.",
			},
			502,
		);
	}
}
