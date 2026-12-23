import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
	authenticate,
	catalog,
	drawingAsset,
	projectPlans,
	reportCookie,
} from "@/flows/default-construction/worker-report/pilot-data";

export const runtime = "nodejs";
const headers = {
	"Cache-Control": "private, no-store",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
};
const cookieOptions = {
	path: "/api/public/limeni-pilot",
	httpOnly: true,
	secure: true,
	sameSite: "strict",
} as const;
function json(data: unknown, status = 200) {
	return NextResponse.json(data, { headers, status });
}
export async function GET(request: NextRequest) {
	const access = authenticate(request);
	if (!access) {
		const response = json(
			{ error: "Atveriet jauno testa saiti vai noskenējiet QR kodu." },
			403,
		);
		if (
			!request.headers.has("authorization") &&
			request.cookies.has(reportCookie)
		)
			response.cookies.set(reportCookie, "", { ...cookieOptions, maxAge: 0 });
		return response;
	}
	const { config, scannedToken } = access;
	const query = new URL(request.url).searchParams;
	const action = query.get("action");
	try {
		if (action === "load") {
			const response = json(await catalog(config));
			response.headers.set("X-Report-Scope", config.tokenHash.slice(0, 24));
			if (scannedToken)
				response.cookies.set(reportCookie, scannedToken, {
					...cookieOptions,
					expires: new Date(config.until),
				});
			return response;
		}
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
