/** @jest-environment node */
import { NextRequest } from "next/server";
import { GET as callback } from "@/app/api/bis/callback/route";
import { GET as connect } from "./connect/route";
import { POST as diaryPost, GET as status } from "./route";
import { GET as settings, POST as update } from "./settings/route";

let mockUser: string | null;
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({
		getUser: async () => (mockUser ? { id: mockUser } : null),
	}),
}));
const mockUpsert = jest.fn();
jest.mock("@/server/actions/BIS/service", () => ({
	upsertUserBisToken: (...args: unknown[]) => mockUpsert(...args),
}));

const origin = "https://www.worksrecorded.com";
const api = `${origin}/api/demo/bis`;
const originalEnv = process.env;
const originalFetch = globalThis.fetch;
const testCase = { id: "11", attributes: { bis_case_name: "Test House" } };
const otherCase = {
	id: "12",
	attributes: { bis_case_name: "Other Test House" },
};
const round = { id: "21", attributes: { name: "Kārta A", round_number: 1 } };
let upstream: jest.Mock;

beforeEach(() => {
	process.env = {
		...originalEnv,
		OZOLU_BIS_OWNER_USER_ID: "test-owner",
		SUPERADMIN: "other-superuser",
		BIS_BASE_URL: "https://test.bis.gov.lv",
		BIS_CLIENT_ID: "test-client",
		BIS_CLIENT_SECRET: "test-client-secret",
		BIS_REDIRECT_URI: `${origin}/api/bis/callback`,
	};
	delete process.env.OZOLU_BIS_CLIENT_ID;
	delete process.env.OZOLU_BIS_CLIENT_SECRET;
	delete process.env.OZOLU_BIS_REDIRECT_URI;
	delete process.env.OZOLU_BIS_CASE_ID;
	delete process.env.OZOLU_BIS_ROUND_ID;
	delete process.env.OZOLU_BIS_ACCESS_TOKEN;
	delete process.env.BIS_TEST_ENV_RELAY_URL;
	delete process.env.BIS_TEST_ENV_RELAY_SECRET;
	mockUser = "test-owner";
	mockUpsert.mockReset();
	upstream = jest.fn();
	globalThis.fetch = upstream;
});

afterEach(() => {
	process.env = originalEnv;
	globalThis.fetch = originalFetch;
});

function saveRequest(body: object, cookie?: string) {
	return new Request(`${api}/settings`, {
		method: "POST",
		headers: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
		body: JSON.stringify(body),
	});
}

function request(url: string, cookie?: string) {
	return new NextRequest(url, { headers: cookie ? { Cookie: cookie } : {} });
}

async function signInAtBis() {
	const started = await connect(request(`${api}/connect`));
	const redirect = new URL(started.headers.get("location") ?? "");
	const cookie = started.headers.get("set-cookie")?.split(";")[0];
	const state = redirect.searchParams.get("state");
	expect(redirect.origin).toBe("https://test.bis.gov.lv");
	expect(redirect.searchParams.get("client_id")).toBe("test-client");
	expect(redirect.searchParams.get("scope")).toContain("logbooks:manage");
	expect(started.headers.get("set-cookie")).toMatch(/HttpOnly/i);
	expect(cookie).toBeTruthy();
	upstream.mockResolvedValueOnce(
		Response.json({
			access_token: "test-access-credential",
			refresh_token: "test-refresh-credential",
			expires_in: 3600,
		}),
	);
	const result = await callback(
		request(`${origin}/api/bis/callback?state=${state}&code=auth-code`, cookie),
	);
	expect(result.headers.get("location")).toBe(
		`${origin}/demo?bis=connected#settings`,
	);
	const session = result.cookies.get("ozolu_bis_connection");
	expect(result.headers.get("set-cookie")).toMatch(/HttpOnly/i);
	expect(result.headers.get("set-cookie")).toMatch(/Secure/i);
	expect(session?.value).toBeTruthy();
	expect(result.headers.get("set-cookie")).not.toMatch(
		/test-(access|refresh)-credential/,
	);
	expect(mockUpsert).not.toHaveBeenCalled();
	return `ozolu_bis_connection=${session?.value}`;
}

it("uses the existing test OAuth app, validates Test House and enables the diary after selection", async () => {
	let cookie = await signInAtBis();
	upstream.mockImplementation(async (url: URL) => {
		if (url.pathname.endsWith("/construction_rounds"))
			return Response.json({ data: [round] });
		if (url.pathname.endsWith("/bis_cases"))
			return Response.json({ data: [testCase, otherCase] });
		throw new Error("Unexpected BIS call");
	});
	const loaded = await settings(request(`${api}/settings`, cookie));
	expect(await loaded.json()).toMatchObject({
		connected: true,
		cases: [{ id: "11" }],
		selectedCase: null,
	});
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: false,
	});

	const invalidCase = await update(
		saveRequest({ operation: "selectCase", id: "12" }, cookie),
	);
	expect(invalidCase.status).toBe(422);
	const savedCase = await update(
		saveRequest({ operation: "selectCase", id: "11" }, cookie),
	);
	cookie = savedCase.headers.get("set-cookie")?.split(";")[0] ?? "";
	expect(cookie).toBeTruthy();

	const invalidRound = await update(
		saveRequest({ operation: "selectRound", id: "22" }, cookie),
	);
	expect(invalidRound.status).toBe(422);
	const savedRound = await update(
		saveRequest({ operation: "selectRound", id: "21" }, cookie),
	);
	cookie = savedRound.headers.get("set-cookie")?.split(";")[0] ?? "";
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: true,
		scope: "11:21",
	});

	const stale = await diaryPost(
		new Request(api, {
			method: "POST",
			headers: { Origin: origin, Cookie: cookie, "x-ozolu-bis-scope": "11:22" },
			body: JSON.stringify({ operation: "sync", links: [] }),
		}),
	);
	expect(stale.status).toBe(409);
	process.env.OZOLU_BIS_ACCESS_TOKEN = "legacy-test-token";
	process.env.OZOLU_BIS_CASE_ID = "11";
	process.env.OZOLU_BIS_ROUND_ID = "21";
	const disconnected = await update(
		saveRequest({ operation: "disconnect" }, cookie),
	);
	expect(disconnected.headers.get("set-cookie")).toMatch(
		/ozolu_bis_connection=;.*Max-Age=0/i,
	);
	expect(await (await status(request(api))).json()).toEqual({ enabled: false });
});

it("rejects an OAuth callback with missing state cookie and leaves production tokens alone", async () => {
	const response = await callback(
		request(`${origin}/api/bis/callback?state=ozolu-wrong&code=auth-code`),
	);
	expect(response.headers.get("location")).toBe(
		`${origin}/demo?bis=error#settings`,
	);
	expect(upstream).not.toHaveBeenCalled();
	expect(mockUpsert).not.toHaveBeenCalled();
});

it("requires the configured WorksRecorded account even for other superusers", async () => {
	mockUser = null;
	const loggedOut = await connect(request(`${api}/connect`));
	expect(loggedOut.headers.get("location")).toContain("/api/auth/login?");
	mockUser = "other-superuser";
	const forbidden = await settings(request(`${api}/settings`));
	expect(await forbidden.json()).toMatchObject({
		access: "forbidden",
		canAuthorize: false,
	});
	const rejected = await update(saveRequest({ operation: "disconnect" }));
	expect(rejected.status).toBe(403);
	const blockedDiary = await status(request(api));
	expect(await blockedDiary.json()).toEqual({ enabled: false });
	const blockedCallback = await callback(
		request(
			`${origin}/api/bis/callback?state=ozolu-other&code=auth-code`,
			"ozolu_bis_oauth=other-superuser%3Aozolu-other",
		),
	);
	expect(blockedCallback.headers.get("location")).toBe(
		`${origin}/demo?bis=error#settings`,
	);
	mockUser = "test-owner";
	process.env.BIS_BASE_URL = "https://bis.gov.lv";
	const unavailable = await connect(request(`${api}/connect`));
	expect(unavailable.headers.get("location")).toBe(
		`${origin}/demo?bis=unavailable#settings`,
	);
	expect(upstream).not.toHaveBeenCalled();
});
