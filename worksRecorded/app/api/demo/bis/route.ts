import { NextResponse } from "next/server";
import { DEMO_BIS_PRODUCTION_ORIGIN } from "@/flows/demo/bis-settings";
import {
	configuredDemoBis,
	configuredProductionDemoBis,
	DemoBisError,
	demoBisLoaders,
	demoBisOperation,
	demoDiaryScope,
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
import { getDemoCopiedWorks } from "@/flows/demo/server/copied-works";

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
				[401, 403, 409, 422].includes(error.status) ? error.status : 502,
			)
		: json(
				{
					error:
						"BIS darbību neizdevās apstiprināt. Pārbaudiet BIS žurnālu pirms atkārtošanas.",
				},
				502,
			);
}

async function loadDiaryConnection(
	request: Request,
	userId: string,
	refresh = false,
	signal?: AbortSignal,
) {
	if (usesProductionDemoBis()) {
		return {
			client: await configuredProductionDemoBis(request, userId, signal),
			requiresScope: true,
		};
	}
	const config = demoBisOAuthConfig(new URL(request.url).origin);
	const connection = readDemoBisConnection(request, userId, config);
	const current =
		refresh && connection && config && demoBisNeedsRefresh(connection)
			? await refreshDemoBisConnection(config, connection)
			: connection;
	const client =
		current || !config
			? await configuredDemoBis(current ?? undefined).catch(
					(error: unknown) => {
						if (!refresh) throw error;
						return null;
					},
				)
			: null;
	return {
		client,
		requiresScope: Boolean(connection),
		persistRefresh:
			config && current && current !== connection
				? (response: NextResponse) =>
						writeDemoBisConnection(response, request, config, current)
				: undefined,
	};
}

export async function GET(request: Request) {
	const kind = new URL(request.url).searchParams.get("kind");
	try {
		const session = await demoBisAccess();
		if (session.access !== "admin") return kind ? unavailable() : disabled();
		if (kind && !Object.hasOwn(demoBisLoaders, kind))
			return json({ error: "Nezināms BIS saraksts." }, 400);
		const { client, persistRefresh } = await loadDiaryConnection(
			request,
			session.userId,
			!kind,
		);
		if (!kind) {
			const copiedWorks =
				client?.origin === DEMO_BIS_PRODUCTION_ORIGIN
					? await getDemoCopiedWorks(client.caseId).catch(() => undefined)
					: undefined;
			const response = client
				? json({
						enabled: true,
						scope: demoDiaryScope(client),
						...("destination" in client
							? { destination: client.destination }
							: {}),
						...(copiedWorks?.length ? { copiedWorks } : {}),
					})
				: disabled();
			return persistRefresh?.(response) ?? response;
		}
		if (!client) return unavailable();
		const scoped = request.headers.get("x-ozolu-bis-scope");
		if (
			(usesProductionDemoBis() || scoped) &&
			scoped !== demoDiaryScope(client)
		)
			return json(
				{ error: "BIS iestatījumi ir mainīti. Atjaunojiet žurnālu." },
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
			return json({ error: "Pārbaudiet BIS pieprasījuma datus." }, 400);
		if (
			usesProductionDemoBis() &&
			parsed.data.operation !== "send" &&
			parsed.data.operation !== "sync"
		)
			return unavailable();
		const { client, requiresScope } = await loadDiaryConnection(
			request,
			session.userId,
			false,
			AbortSignal.timeout(42_000),
		);
		if (!client) return unavailable();
		const scoped = request.headers.get("x-ozolu-bis-scope");
		if ((requiresScope || scoped) && scoped !== demoDiaryScope(client))
			return json(
				{ error: "BIS iestatījumi ir mainīti. Atjaunojiet žurnālu." },
				409,
			);
		return json(await runDemoBisOperation(client, parsed.data));
	} catch (error) {
		return error instanceof SyntaxError
			? json({ error: "Nederīgs BIS pieprasījums." }, 400)
			: failure(error);
	}
}
