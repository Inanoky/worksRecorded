import { NextResponse } from "next/server";
import { DEMO_SETTINGS_PATH } from "@/flows/demo/bis-settings";
import {
	demoBisAccess,
	demoBisLoginUrl,
	demoBisOAuthConfig,
	demoPrivateHeaders,
	demoSettingsUrl,
	startDemoBisOAuth,
	usesProductionDemoBis,
} from "@/flows/demo/server/bis-oauth";
import {
	canAuthorizeProductionDemoBis,
	setProductionDemoBisSelection,
} from "@/flows/demo/server/production-bis";
import { ensureUserBisAccessToken } from "@/server/actions/BIS/service";

export async function GET(request: Request) {
	const { origin } = new URL(request.url);
	const session = await demoBisAccess();
	if (session.access === "signed-out")
		return NextResponse.redirect(new URL(demoBisLoginUrl(), origin), {
			headers: demoPrivateHeaders,
		});
	if (session.access !== "admin")
		return NextResponse.redirect(demoSettingsUrl(origin, "unavailable"), {
			headers: demoPrivateHeaders,
		});
	const production = usesProductionDemoBis();
	if (production && canAuthorizeProductionDemoBis()) {
		const token = await ensureUserBisAccessToken(session.userId).catch(
			() => null,
		);
		if (token?.accessToken)
			return setProductionDemoBisSelection(
				NextResponse.redirect(demoSettingsUrl(origin, "connected"), {
					headers: demoPrivateHeaders,
				}),
				request,
				{ userId: session.userId },
			);
		const connect = new URL("/api/bis/connect", origin);
		connect.searchParams.set("returnTo", DEMO_SETTINGS_PATH);
		return NextResponse.redirect(connect, { headers: demoPrivateHeaders });
	}
	const config = production ? null : demoBisOAuthConfig(origin);
	if (!config)
		return NextResponse.redirect(demoSettingsUrl(origin, "unavailable"), {
			headers: demoPrivateHeaders,
		});
	return startDemoBisOAuth(request, session.userId, config);
}
