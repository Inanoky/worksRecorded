import { z } from "zod";
import {
	authenticate,
	catalog,
	drawingAsset,
	projectPlans,
} from "@/flows/default-construction/worker-report/pilot-data";

export const runtime = "nodejs";
const headers = {
	"Cache-Control": "private, no-store",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
};
function json(data: unknown, status = 200) {
	return Response.json(data, { headers, status });
}
export async function GET(request: Request) {
	const config = authenticate(request);
	if (!config)
		return json(
			{ error: "Atveriet jauno testa saiti vai noskenējiet QR kodu." },
			403,
		);
	const query = new URL(request.url).searchParams;
	const action = query.get("action");
	try {
		if (action === "load") return json(await catalog(config));
		const site = z.string().uuid().safeParse(query.get("site"));
		if (site.success) {
			if (action === "plans")
				return json(
					(await projectPlans(site.data, true)).map(({ plan }) => plan),
				);
			const key = query.get("key");
			if (action === "asset" && key && /^[a-f0-9]{64}$/.test(key)) {
				const asset = await drawingAsset(site.data, key, query.get("tile"));
				if (asset)
					return new Response(new Uint8Array(asset.bytes), {
						headers: { ...headers, "content-type": asset.type },
					});
			}
		}
		return json({ error: "Plāns nav pieejams. Atjaunojiet sarakstu." }, 404);
	} catch {
		return json({ error: "Neizdevās ielādēt datus. Mēģiniet vēlreiz." }, 503);
	}
}
