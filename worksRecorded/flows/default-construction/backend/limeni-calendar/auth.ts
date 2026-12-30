import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { auth } from "googleapis/build/src/apis/calendar";
import { LIMENI_ORGANIZATION_ID } from "../../lib/diary-photos";

export const scope = "https://www.googleapis.com/auth/calendar.app.created";
export const cookieName = "wr-limeni-calendar";
export const lifetime = 600;
export const callbackPath = "/api/limeni/grafiks/calendar/callback";

export function calendarConfig() {
	const id = process.env.LIMENI_GOOGLE_CLIENT_ID?.trim();
	const secret = process.env.LIMENI_GOOGLE_CLIENT_SECRET?.trim();
	const key = Buffer.from(process.env.LIMENI_CALENDAR_KEY ?? "", "base64");
	const origin =
		process.env.LIMENI_CALENDAR_ORIGIN?.trim() ||
		"https://www.worksrecorded.com";
	if (!id || !secret || key.length !== 32) return null;
	try {
		const url = new URL(origin);
		if (
			url.origin !== origin ||
			(url.protocol !== "https:" &&
				!(url.hostname === "localhost" && url.protocol === "http:"))
		)
			return null;
	} catch {
		return null;
	}
	return { id, secret, key, origin };
}
export type CalendarConfig = NonNullable<ReturnType<typeof calendarConfig>>;

export function googleClient(config: CalendarConfig) {
	return new auth.OAuth2(
		config.id,
		config.secret,
		config.origin + callbackPath,
	);
}

function context(userId: string, purpose: "oauth" | "token") {
	return Buffer.from(JSON.stringify([purpose, LIMENI_ORGANIZATION_ID, userId]));
}

export function seal(
	config: CalendarConfig,
	userId: string,
	purpose: "oauth" | "token",
	value: string,
) {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", config.key, iv);
	cipher.setAAD(context(userId, purpose));
	const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
	return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

export function unseal(
	config: CalendarConfig,
	userId: string,
	purpose: "oauth" | "token",
	value: string,
) {
	const bytes = Buffer.from(value, "base64url");
	const decipher = createDecipheriv(
		"aes-256-gcm",
		config.key,
		bytes.subarray(0, 12),
	);
	decipher.setAAD(context(userId, purpose));
	decipher.setAuthTag(bytes.subarray(12, 28));
	return Buffer.concat([
		decipher.update(bytes.subarray(28)),
		decipher.final(),
	]).toString("utf8");
}

export async function beginConnection(config: CalendarConfig, userId: string) {
	const oauth = googleClient(config);
	const state = randomBytes(32).toString("base64url");
	const { codeVerifier, codeChallenge } =
		await oauth.generateCodeVerifierAsync();
	if (!codeChallenge) throw Error("No challenge");
	const url = new URL(
		oauth.generateAuthUrl({
			scope,
			state,
			access_type: "offline",
			prompt: "consent select_account",
			code_challenge: codeChallenge,
		}),
	);
	url.searchParams.set("code_challenge_method", "S256");
	const cookie = seal(
		config,
		userId,
		"oauth",
		JSON.stringify({
			state,
			codeVerifier,
			expires: Date.now() + lifetime * 1000,
		}),
	);
	return { url: url.href, cookie };
}

export async function completeConnection(
	config: CalendarConfig,
	userId: string,
	cookie: string,
	params: URLSearchParams,
) {
	const grant = JSON.parse(unseal(config, userId, "oauth", cookie));
	const code = params.get("code");
	if (
		!code ||
		!grant.state ||
		params.get("state") !== grant.state ||
		grant.expires <= Date.now()
	)
		throw Error("Invalid authorization");
	const { tokens } = await googleClient(config).getToken({
		code,
		codeVerifier: grant.codeVerifier,
	});
	if (!tokens.refresh_token || !tokens.scope?.split(" ").includes(scope))
		throw Error("Missing grant");
	return seal(config, userId, "token", tokens.refresh_token);
}
