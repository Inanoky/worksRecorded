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
	writeDemoBisConnection,
} from "@/flows/demo/server/bis-oauth";

const id = z.string().regex(/^[1-9]\d{0,14}$/);
const update = z.discriminatedUnion("operation", [
	z.object({ operation: z.literal("disconnect") }).strict(),
	z.object({ operation: z.literal("selectCase"), id }).strict(),
	z.object({ operation: z.literal("selectRound"), id }).strict(),
]);
const json = (body: unknown, status = 200) =>
	NextResponse.json(body, { status, headers: demoPrivateHeaders });
const denied = () =>
	json({ error: "Nepieciešama piekļuve Ozolu testa BIS." }, 403);

export async function GET(request: Request) {
	const session = await demoBisAccess();
	const data: DemoBisSettings = {
		access: session.access,
		canAuthorize: false,
		connected: false,
		selectedCase: null,
		selectedRound: null,
		cases: [],
		rounds: [],
	};
	if (session.access !== "admin") return json(data);
	const config = demoBisOAuthConfig(new URL(request.url).origin);
	data.canAuthorize = Boolean(config);
	const connection = readDemoBisConnection(request, session.userId, config);
	if (!config || !connection) return json(data);
	data.connected = true;
	let current = connection;
	try {
		if (demoBisNeedsRefresh(current))
			current = await refreshDemoBisConnection(config, current);
		const portal = testBisPortal(current.accessToken);
		data.cases = await listTestHouseCases(portal);
		data.selectedCase =
			data.cases.find((option) => option.id === current.caseId) ?? null;
		if (data.selectedCase) {
			data.rounds = await listTestHouseRounds(portal, data.selectedCase.id);
			data.selectedRound =
				data.rounds.find((option) => option.id === current.roundId) ?? null;
		}
		if (data.cases.length === 0)
			data.message = "Test House nav pieejams šim BIS testa kontam.";
	} catch (error) {
		data.message =
			error instanceof DemoBisError
				? error.message
				: "Neizdevās atjaunot testa BIS savienojumu. Atvienojiet un pieslēdziet BIS vēlreiz.";
	}
	const response = json(data);
	return current === connection
		? response
		: writeDemoBisConnection(response, request, config, current);
}

export async function POST(request: Request) {
	const { origin } = new URL(request.url);
	if (request.headers.get("origin") !== origin) return denied();
	const session = await demoBisAccess();
	if (session.access !== "admin") return denied();
	const input = update.safeParse(await request.json().catch(() => null));
	if (!input.success)
		return json({ error: "Pārbaudiet testa BIS iestatījumus." }, 400);
	if (input.data.operation === "disconnect")
		return clearDemoBisConnection(json({ ok: true }), request);
	const config = demoBisOAuthConfig(origin);
	const connection = readDemoBisConnection(request, session.userId, config);
	if (!config || !connection)
		return json({ error: "Vispirms pieslēdziet testa BIS." }, 401);
	try {
		const current = demoBisNeedsRefresh(connection)
			? await refreshDemoBisConnection(config, connection)
			: connection;
		const portal = testBisPortal(current.accessToken);
		const cases = await listTestHouseCases(portal);
		const selected = cases.find((item) => item.id === current.caseId);
		if (input.data.operation === "selectCase") {
			const caseId = input.data.id;
			if (selected && selected.id !== caseId)
				return json(
					{ error: "Test House jau ir piesaistīts šim savienojumam." },
					409,
				);
			if (!cases.some((item) => item.id === caseId))
				return json({ error: "Izvēlētā Test House lieta nav pieejama." }, 422);
			return writeDemoBisConnection(json({ ok: true }), request, config, {
				...current,
				caseId,
				roundId: current.caseId === caseId ? current.roundId : undefined,
			});
		}
		if (!selected)
			return json({ error: "Vispirms izvēlieties Test House lietu." }, 422);
		const rounds = await listTestHouseRounds(portal, selected.id);
		const roundId = input.data.id;
		if (!rounds.some((item) => item.id === roundId))
			return json(
				{ error: "Izvēlētā būvdarbu kārta Test House lietā nav pieejama." },
				422,
			);
		return writeDemoBisConnection(json({ ok: true }), request, config, {
			...current,
			roundId,
		});
	} catch (error) {
		return json(
			{
				error:
					error instanceof DemoBisError
						? error.message
						: "Testa BIS iestatījumus neizdevās saglabāt.",
			},
			502,
		);
	}
}
