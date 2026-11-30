import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import {
	configuredDemoBis,
	DemoBisError,
	demoBisLoaders,
	demoBisOperation,
	runDemoBisOperation,
} from "@/flows/demo/server/bis";
import { isSuperUserId } from "@/lib/utils/super-user";

export const maxDuration = 60;
const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) =>
	Response.json(body, { status, headers });
const unavailable = () =>
	json({ error: "Ozolu testa BIS savienojums nav pieejams." }, 403);

async function allowed() {
	if (!process.env.OZOLU_BIS_ACCESS_TOKEN) return false;
	const user = await getKindeServerSession().getUser();
	return isSuperUserId(user?.id);
}

function failure(error: unknown) {
	return error instanceof DemoBisError
		? json({ error: error.message }, error.status === 422 ? 422 : 502)
		: json(
				{
					error:
						"Testa BIS darbību neizdevās apstiprināt. Pārbaudiet testa žurnālu pirms atkārtošanas.",
				},
				502,
			);
}

export async function GET(request: Request) {
	const kind = new URL(request.url).searchParams.get("kind");
	try {
		if (!(await allowed()))
			return kind ? unavailable() : json({ enabled: false });
		if (kind && !Object.hasOwn(demoBisLoaders, kind))
			return json({ error: "Nezināms testa BIS saraksts." }, 400);
		const client = await configuredDemoBis();
		if (!kind) return json({ enabled: Boolean(client) });
		if (!client) return unavailable();
		return json({
			data: await demoBisLoaders[kind as keyof typeof demoBisLoaders](client),
		});
	} catch (error) {
		return kind ? failure(error) : json({ enabled: false });
	}
}

export async function POST(request: Request) {
	if (request.headers.get("origin") !== new URL(request.url).origin)
		return unavailable();
	try {
		if (!(await allowed())) return unavailable();
		const body = await request.text();
		if (body.length > 24_000)
			return json({ error: "Pieprasījums ir pārāk liels." }, 413);
		const parsed = demoBisOperation.safeParse(JSON.parse(body));
		if (!parsed.success)
			return json({ error: "Pārbaudiet testa BIS pieprasījuma datus." }, 400);
		const client = await configuredDemoBis();
		if (!client) return unavailable();
		return json(await runDemoBisOperation(client, parsed.data));
	} catch (error) {
		return error instanceof SyntaxError
			? json({ error: "Nederīgs testa BIS pieprasījums." }, 400)
			: failure(error);
	}
}
