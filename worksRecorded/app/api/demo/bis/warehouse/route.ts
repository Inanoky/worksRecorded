import { NextResponse } from "next/server";
import {
	configuredProductionDemoBis,
	DemoBisError,
	demoDiaryScope,
} from "@/flows/demo/server/bis";
import {
	demoBisAccess,
	demoPrivateHeaders,
	usesProductionDemoBis,
} from "@/flows/demo/server/bis-oauth";
import {
	demoWarehouseBisInput,
	loadDemoWarehouseBisOptions,
	runDemoWarehouseBisOperation,
} from "@/flows/demo/server/warehouse-bis";

export const maxDuration = 60;
const json = (body: unknown, status = 200) =>
	NextResponse.json(body, { status, headers: demoPrivateHeaders });

async function connection(request: Request, signal?: AbortSignal) {
	const session = await demoBisAccess();
	if (session.access !== "admin" || !usesProductionDemoBis())
		throw new DemoBisError(
			"Ozolu noliktavas BIS savienojums nav pieejams.",
			403,
		);
	const client = await configuredProductionDemoBis(
		request,
		session.userId,
		signal,
	);
	if (!client)
		throw new DemoBisError(
			"Vispirms piesaistiet BIS lietu un izvēlieties kārtu, ja lieta ir sadalīta kārtās.",
			403,
		);
	if (request.headers.get("x-ozolu-bis-scope") !== demoDiaryScope(client))
		throw new DemoBisError(
			"BIS iestatījumi ir mainīti. Atjaunojiet noliktavu.",
			409,
		);
	return client;
}

function failed(error: unknown) {
	return error instanceof DemoBisError
		? json(
				{ error: error.message },
				[401, 403, 409, 422].includes(error.status) ? error.status : 502,
			)
		: json(
				{
					error:
						"BIS pieprasījumu neizdevās pabeigt. Pirms atkārtošanas pārbaudiet BIS žurnālu.",
				},
				502,
			);
}

export async function GET(request: Request) {
	try {
		return json(await loadDemoWarehouseBisOptions(await connection(request)));
	} catch (error) {
		return failed(error);
	}
}

export async function POST(request: Request) {
	if (request.headers.get("origin") !== new URL(request.url).origin)
		return json({ error: "Nederīgs BIS pieprasījuma avots." }, 403);
	try {
		const body = await request.text();
		if (body.length > 10_000)
			return json({ error: "BIS pieprasījums ir pārāk liels." }, 413);
		const parsed = demoWarehouseBisInput.safeParse(JSON.parse(body));
		if (!parsed.success)
			return json({ error: "Pārbaudiet materiāla datus un pielikumu." }, 400);
		const client = await connection(request, AbortSignal.timeout(42_000));
		return json(await runDemoWarehouseBisOperation(client, parsed.data));
	} catch (error) {
		return error instanceof SyntaxError
			? json({ error: "Nederīgs BIS pieprasījums." }, 400)
			: failed(error);
	}
}
