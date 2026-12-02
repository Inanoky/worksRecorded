import { NextResponse } from "next/server";
import {
	configuredDemoBis,
	DemoBisError,
	demoBisLoaders,
	demoBisOperation,
	runDemoBisOperation,
} from "@/flows/demo/server/bis";
import {
	demoBisAccess,
	demoBisNeedsRefresh,
	demoBisOAuthConfig,
	demoPrivateHeaders,
	readDemoBisConnection,
	refreshDemoBisConnection,
	usesProductionDemoBis,
	writeDemoBisConnection,
} from "@/flows/demo/server/bis-oauth";

export const maxDuration = 60;
const json = (body: unknown, status = 200) =>
	NextResponse.json(body, { status, headers: demoPrivateHeaders });
const unavailable = () =>
	json({ error: "Ozolu BIS žurnāla savienojums nav pieejams." }, 403);
const disabled = () => json({ enabled: false });

function failure(error: unknown) {
	return error instanceof DemoBisError
		? json(
				{ error: error.message },
				error.status === 422 ? 422 : error.status === 401 ? 401 : 502,
			)
		: json(
				{
					error:
						"Testa BIS darbību neizdevās apstiprināt. Pārbaudiet testa žurnālu pirms atkārtošanas.",
				},
				502,
			);
}

function readConnection(request: Request, userId: string) {
	const config = demoBisOAuthConfig(new URL(request.url).origin);
	return { config, connection: readDemoBisConnection(request, userId, config) };
}

export async function GET(request: Request) {
	const kind = new URL(request.url).searchParams.get("kind");
	if (usesProductionDemoBis()) return kind ? unavailable() : disabled();
	try {
		const session = await demoBisAccess();
		if (session.access !== "admin") return kind ? unavailable() : disabled();
		if (kind && !Object.hasOwn(demoBisLoaders, kind))
			return json({ error: "Nezināms testa BIS saraksts." }, 400);
		const { config, connection } = readConnection(request, session.userId);
		const current =
			!kind && connection && config && demoBisNeedsRefresh(connection)
				? await refreshDemoBisConnection(config, connection)
				: connection;
		if (!kind) {
			let response: NextResponse;
			try {
				const client =
					current || !config
						? await configuredDemoBis(current ?? undefined)
						: null;
				response = client
					? json({ enabled: true, scope: `${client.caseId}:${client.round}` })
					: disabled();
			} catch {
				response = disabled();
			}
			return config && current && current !== connection
				? writeDemoBisConnection(response, request, config, current)
				: response;
		}
		const client =
			current || !config ? await configuredDemoBis(current ?? undefined) : null;
		if (!client) return unavailable();
		if (
			request.headers.get("x-ozolu-bis-scope") &&
			request.headers.get("x-ozolu-bis-scope") !==
				`${client.caseId}:${client.round}`
		)
			return json(
				{ error: "Test House iestatījumi ir mainīti. Atjaunojiet žurnālu." },
				409,
			);
		return json({
			data: await demoBisLoaders[kind as keyof typeof demoBisLoaders](client),
		});
	} catch (error) {
		return kind ? failure(error) : disabled();
	}
}

export async function POST(request: Request) {
	if (usesProductionDemoBis()) return unavailable();
	if (request.headers.get("origin") !== new URL(request.url).origin)
		return unavailable();
	try {
		const session = await demoBisAccess();
		if (session.access !== "admin") return unavailable();
		const body = await request.text();
		if (body.length > 24_000)
			return json({ error: "Pieprasījums ir pārāk liels." }, 413);
		const parsed = demoBisOperation.safeParse(JSON.parse(body));
		if (!parsed.success)
			return json({ error: "Pārbaudiet testa BIS pieprasījuma datus." }, 400);
		const { config, connection } = readConnection(request, session.userId);
		const client =
			connection || !config
				? await configuredDemoBis(connection ?? undefined)
				: null;
		if (!client) return unavailable();
		const scoped = request.headers.get("x-ozolu-bis-scope");
		const scope = `${client.caseId}:${client.round}`;
		if ((connection || scoped) && scoped !== scope)
			return json(
				{ error: "Test House iestatījumi ir mainīti. Atjaunojiet žurnālu." },
				409,
			);
		return json(await runDemoBisOperation(client, parsed.data));
	} catch (error) {
		return error instanceof SyntaxError
			? json({ error: "Nederīgs testa BIS pieprasījums." }, 400)
			: failure(error);
	}
}
