import "server-only";

import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
	randomUUID,
} from "node:crypto";
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	DEMO_BIS_TEST_ORIGIN,
	DEMO_SETTINGS_PATH,
} from "../bis-settings";
import { fetchDemoBis } from "./bis-transport";

export const DEMO_BIS_STATE_PREFIX = "ozolu-";
const STATE_COOKIE = "ozolu_bis_oauth";
const CONNECTION_COOKIE = "ozolu_bis_connection";
const maxSessionAge = 60 * 60 * 24 * 7;
const scopes = "bis_case_documents:manage logbooks:manage";
const numericId = z.string().regex(/^[1-9]\d{0,14}$/);
const connectionSchema = z.object({
	userId: z.string(),
	accessToken: z.string().min(1),
	refreshToken: z.string().min(1),
	expiresAt: z.number().int(),
	caseId: numericId.optional(),
	roundId: numericId.optional(),
});
export type DemoBisConnection = z.infer<typeof connectionSchema>;

export const demoPrivateHeaders = { "Cache-Control": "private, no-store" };

export function isDemoBisOwner(userId: string | null | undefined) {
	const owner = process.env.OZOLU_BIS_OWNER_USER_ID?.trim();
	return Boolean(owner && userId === owner);
}

export function usesProductionDemoBis() {
	return (
		process.env.BIS_BASE_URL?.replace(/\/+$/, "") === DEMO_BIS_PRODUCTION_ORIGIN
	);
}

export async function demoBisAccess() {
	const user = await getKindeServerSession().getUser();
	if (!user) return { access: "signed-out" as const };
	if (!isDemoBisOwner(user.id)) return { access: "forbidden" as const };
	return { access: "admin" as const, userId: user.id };
}

function onTestBis(value: string | undefined) {
	return value?.trim().replace(/\/+$/, "") === DEMO_BIS_TEST_ORIGIN;
}

export function demoBisOAuthConfig(origin: string) {
	const localTestConfig = onTestBis(process.env.BIS_BASE_URL);
	const demoId = process.env.OZOLU_BIS_CLIENT_ID?.trim();
	const demoSecret = process.env.OZOLU_BIS_CLIENT_SECRET?.trim();
	const clientId =
		demoId || (localTestConfig ? process.env.BIS_CLIENT_ID?.trim() : undefined);
	const clientSecret =
		demoSecret ||
		(localTestConfig ? process.env.BIS_CLIENT_SECRET?.trim() : undefined);
	if (!clientId || !clientSecret || Boolean(demoId) !== Boolean(demoSecret))
		return null;
	const redirectUri =
		process.env.OZOLU_BIS_REDIRECT_URI?.trim() ||
		(localTestConfig ? process.env.BIS_REDIRECT_URI?.trim() : undefined) ||
		new URL("/api/bis/callback", origin).href;
	try {
		const url = new URL(redirectUri);
		const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
		if (
			(!loopback && url.protocol !== "https:") ||
			(loopback && !["https:", "http:"].includes(url.protocol)) ||
			!["/", "/api/bis/callback"].includes(url.pathname) ||
			url.username ||
			url.password ||
			url.search ||
			url.hash
		)
			return null;
	} catch {
		return null;
	}
	return { clientId, clientSecret, redirectUri };
}
type OAuthConfig = NonNullable<ReturnType<typeof demoBisOAuthConfig>>;

export function demoSettingsUrl(origin: string, status?: string) {
	const target = new URL(DEMO_SETTINGS_PATH, origin);
	if (status) target.searchParams.set("bis", status);
	return target;
}

export function demoBisLoginUrl() {
	return `/api/auth/login?post_login_redirect_url=${encodeURIComponent(DEMO_SETTINGS_PATH)}`;
}

export function readCookie(request: Request, name: string) {
	const value = request.headers
		.get("cookie")
		?.split(";")
		.map((part) => part.trim())
		.find((part) => part.startsWith(`${name}=`))
		?.slice(name.length + 1);
	if (!value) return undefined;
	try {
		return decodeURIComponent(value);
	} catch {
		return undefined;
	}
}

export function cookieOptions(request: Request, maxAge: number) {
	return {
		httpOnly: true,
		sameSite: "lax" as const,
		secure: new URL(request.url).protocol === "https:",
		path: "/",
		maxAge,
	};
}

function responseRedirect(url: URL) {
	return NextResponse.redirect(url, { headers: demoPrivateHeaders });
}

export function startDemoBisOAuth(
	request: Request,
	userId: string,
	config: OAuthConfig,
) {
	const origin = new URL(request.url).origin;
	const callbackOrigin = new URL(config.redirectUri).origin;
	if (callbackOrigin !== origin)
		return responseRedirect(new URL("/api/demo/bis/connect", callbackOrigin));
	const state = DEMO_BIS_STATE_PREFIX + randomUUID();
	const authorize = new URL(
		"/bisp/api/auth/oauth2.0/authorize",
		DEMO_BIS_TEST_ORIGIN,
	);
	authorize.search = new URLSearchParams({
		response_type: "code",
		client_id: config.clientId,
		redirect_uri: config.redirectUri,
		scope: scopes,
		state,
	}).toString();
	const response = responseRedirect(authorize);
	response.cookies.set(
		STATE_COOKIE,
		`${encodeURIComponent(userId)}:${state}`,
		cookieOptions(request, 600),
	);
	return response;
}

function cookieKey(config: OAuthConfig) {
	return createHash("sha256")
		.update("worksrecorded:ozolu-bis:v1")
		.update("\0")
		.update(config.clientId)
		.update("\0")
		.update(config.clientSecret)
		.digest();
}

export function readDemoBisConnection(
	request: Request,
	userId: string,
	config: OAuthConfig | null,
) {
	const value = readCookie(request, CONNECTION_COOKIE);
	if (!value || !config || value.length > 3800) return null;
	try {
		const packed = Buffer.from(value, "base64url");
		const decipher = createDecipheriv(
			"aes-256-gcm",
			cookieKey(config),
			packed.subarray(0, 12),
		);
		decipher.setAuthTag(packed.subarray(12, 28));
		const plaintext = Buffer.concat([
			decipher.update(packed.subarray(28)),
			decipher.final(),
		]);
		const parsed = connectionSchema.safeParse(
			JSON.parse(plaintext.toString("utf8")),
		);
		return parsed.success && parsed.data.userId === userId ? parsed.data : null;
	} catch {
		return null;
	}
}

export function writeDemoBisConnection(
	response: NextResponse,
	request: Request,
	config: OAuthConfig,
	connection: DemoBisConnection,
) {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", cookieKey(config), iv);
	const sealed = Buffer.concat([
		cipher.update(JSON.stringify(connection), "utf8"),
		cipher.final(),
	]);
	const value = Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString(
		"base64url",
	);
	if (value.length > 3800)
		throw new Error("Testa BIS savienojums pārsniedz atļauto izmēru.");
	response.cookies.set(
		CONNECTION_COOKIE,
		value,
		cookieOptions(request, maxSessionAge),
	);
	return response;
}

export function clearDemoBisConnection(
	response: NextResponse,
	request: Request,
) {
	response.cookies.set(CONNECTION_COOKIE, "", cookieOptions(request, 0));
	return response;
}

async function testBisToken(config: OAuthConfig, payload: URLSearchParams) {
	const response = await fetchDemoBis(
		new URL("/bisp/api/auth/oauth2.0/token", DEMO_BIS_TEST_ORIGIN),
		{
			method: "POST",
			headers: {
				Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
				"Content-Type": "application/x-www-form-urlencoded",
				Accept: "application/json",
			},
			body: payload,
		},
	);
	const result = z
		.object({
			access_token: z.string().min(1),
			refresh_token: z.string().min(1).optional(),
			expires_in: z.coerce.number().positive().optional(),
		})
		.safeParse(await response.json().catch(() => null));
	if (!response.ok || !result.success)
		throw new Error("Testa BIS neapstiprināja autorizāciju.");
	return {
		accessToken: result.data.access_token,
		refreshToken: result.data.refresh_token,
		expiresAt: Date.now() + Math.floor((result.data.expires_in ?? 3600) * 1000),
	};
}

export async function refreshDemoBisConnection(
	config: OAuthConfig,
	connection: DemoBisConnection,
) {
	const token = await testBisToken(
		config,
		new URLSearchParams({
			grant_type: "refresh_token",
			refresh_token: connection.refreshToken,
		}),
	);
	return {
		...connection,
		...token,
		refreshToken: token.refreshToken ?? connection.refreshToken,
	};
}

export function demoBisNeedsRefresh(connection: DemoBisConnection) {
	return connection.expiresAt <= Date.now() + 30_000;
}

export async function finishDemoBisOAuth(
	request: Request,
	userId: string | undefined,
) {
	const url = new URL(request.url);
	const state = url.searchParams.get("state");
	const code = url.searchParams.get("code");
	const response = responseRedirect(demoSettingsUrl(url.origin, "error"));
	response.cookies.set(STATE_COOKIE, "", cookieOptions(request, 0));
	const config = demoBisOAuthConfig(url.origin);
	if (
		!userId ||
		!isDemoBisOwner(userId) ||
		usesProductionDemoBis() ||
		!config ||
		!state?.startsWith(DEMO_BIS_STATE_PREFIX) ||
		!code ||
		code.length > 2048 ||
		url.searchParams.has("error") ||
		readCookie(request, STATE_COOKIE) !==
			`${encodeURIComponent(userId)}:${state}` ||
		new URL(config.redirectUri).origin !== url.origin
	)
		return response;
	try {
		const token = await testBisToken(
			config,
			new URLSearchParams({
				grant_type: "authorization_code",
				code,
				redirect_uri: config.redirectUri,
			}),
		);
		if (!token.refreshToken) return response;
		const previous = readDemoBisConnection(request, userId, config);
		const connected = responseRedirect(
			demoSettingsUrl(url.origin, "connected"),
		);
		connected.cookies.set(STATE_COOKIE, "", cookieOptions(request, 0));
		return writeDemoBisConnection(connected, request, config, {
			...previous,
			userId,
			...token,
			refreshToken: token.refreshToken,
		});
	} catch {
		return response;
	}
}
