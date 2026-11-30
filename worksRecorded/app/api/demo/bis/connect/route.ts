import { NextResponse } from "next/server";
import {
	demoBisAccess,
	demoBisLoginUrl,
	demoBisOAuthConfig,
	demoPrivateHeaders,
	demoSettingsUrl,
	startDemoBisOAuth,
} from "@/flows/demo/server/bis-oauth";

export async function GET(request: Request) {
	const { origin } = new URL(request.url);
	const session = await demoBisAccess();
	if (session.access === "signed-out")
		return NextResponse.redirect(new URL(demoBisLoginUrl(), origin), {
			headers: demoPrivateHeaders,
		});
	const config = demoBisOAuthConfig(origin);
	if (session.access !== "admin" || !config)
		return NextResponse.redirect(demoSettingsUrl(origin, "unavailable"), {
			headers: demoPrivateHeaders,
		});
	return startDemoBisOAuth(request, session.userId, config);
}
