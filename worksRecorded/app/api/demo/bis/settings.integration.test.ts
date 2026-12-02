/** @jest-environment node */
import { NextRequest } from "next/server";
import { GET as callback } from "@/app/api/bis/callback/route";
import { GET as hostedConnect } from "@/app/api/bis/connect/route";
import { DEMO_SITE_ID } from "@/flows/demo/constants";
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
const mockEnsureToken = jest.fn();
const mockExchange = jest.fn();
const mockListCases = jest.fn();
const mockListRounds = jest.fn();
const mockSiteBisConfig = jest.fn();
const mockCopies = jest.fn();
const mockCookies = new Map<string, { value: string }>();
jest.mock("next/headers", () => ({
	cookies: async () => ({
		get: (name: string) => mockCookies.get(name),
		set: (name: string, value: string) => mockCookies.set(name, { value }),
		delete: ({ name }: { name: string }) => mockCookies.delete(name),
	}),
}));
jest.mock("@/server/actions/BIS/service", () => ({
	upsertUserBisToken: (...args: unknown[]) => mockUpsert(...args),
	ensureUserBisAccessToken: (...args: unknown[]) => mockEnsureToken(...args),
	exchangeBisAuthorizationCode: (...args: unknown[]) => mockExchange(...args),
	fetchBisAvailableCases: (...args: unknown[]) => mockListCases(...args),
	fetchBisCaseConstructionRounds: (...args: unknown[]) =>
		mockListRounds(...args),
	getSiteBisConfig: (...args: unknown[]) => mockSiteBisConfig(...args),
	isBisHostedAuthorizationEnabled: () => Boolean(process.env.BIS_REDIRECT_URI),
	getBisAuthorizeUrl: (state: string) =>
		`https://bis.gov.lv/bisp/api/auth/oauth2.0/authorize?state=${state}`,
}));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		sitediaryrecords: { findMany: (...args: unknown[]) => mockCopies(...args) },
	},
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
	mockCookies.clear();
	mockUpsert.mockReset();
	mockEnsureToken.mockReset().mockResolvedValue(null);
	mockExchange.mockReset();
	mockListCases.mockReset();
	mockListRounds.mockReset();
	mockSiteBisConfig.mockReset().mockResolvedValue(null);
	mockCopies.mockReset().mockResolvedValue([]);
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
	delete process.env.BIS_CLIENT_SECRET;
	const unavailable = await connect(request(`${api}/connect`));
	expect(unavailable.headers.get("location")).toBe(
		`${origin}/demo?bis=unavailable#settings`,
	);
	expect(upstream).not.toHaveBeenCalled();
});

it("uses the standard production BIS callback for the demo owner", async () => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv";
	const start = await connect(request(`${api}/connect`));
	const hostedUrl = start.headers.get("location") ?? "";
	expect(new URL(hostedUrl).pathname).toBe("/api/bis/connect");
	expect(new URL(hostedUrl).searchParams.get("returnTo")).toBe(
		"/demo#settings",
	);
	const auth = await hostedConnect(request(hostedUrl));
	const authorization = new URL(auth.headers.get("location") ?? "");
	expect(authorization.origin).toBe("https://bis.gov.lv");
	const state = authorization.searchParams.get("state");
	expect(state).toBeTruthy();
	const returnUrl = `${origin}/api/bis/callback?state=${state}&code=live-code`;
	mockExchange.mockResolvedValue({
		access_token: "live-access",
		refresh_token: "live-refresh",
	});
	const savedCookies = [...mockCookies];
	mockUser = "other-superuser";
	expect(
		(await hostedConnect(request(hostedUrl))).headers.get("location"),
	).toBe(`${origin}/demo?bis=unavailable#settings`);
	expect((await callback(request(returnUrl))).headers.get("location")).toBe(
		`${origin}/demo?bis=unavailable#settings`,
	);
	expect(mockExchange).not.toHaveBeenCalled();

	mockUser = "test-owner";
	for (const [name, value] of savedCookies) mockCookies.set(name, value);
	const connected = await callback(request(returnUrl));
	expect(connected.headers.get("location")).toBe(
		`${origin}/demo?bis=connected#settings`,
	);
	expect(connected.headers.get("set-cookie")).toMatch(
		/ozolu_bis_live_selection=.*HttpOnly/,
	);
	expect(connected.headers.get("set-cookie")).not.toMatch(
		/live-access|live-refresh/,
	);
	expect(mockExchange).toHaveBeenCalledWith("live-code");
	expect(mockUpsert).toHaveBeenCalledWith(
		"test-owner",
		"live-access",
		"live-refresh",
	);
});

it("enables production sending after case and round selection without sending a record", async () => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv/";
	mockEnsureToken.mockResolvedValue({ accessToken: "live-access" });
	mockListCases.mockResolvedValue([
		{ id: "301", constructionName: "Authorized case" },
	]);
	mockListRounds.mockResolvedValue([
		{ id: "401", name: "Authorized round", label: "Authorized round" },
	]);
	const initial = await settings(request(`${api}/settings`));
	expect(await initial.json()).toMatchObject({
		environment: "production",
		connected: false,
	});
	expect(mockEnsureToken).not.toHaveBeenCalled();
	const started = await connect(request(`${api}/connect`));
	let cookie = started.headers.get("set-cookie")?.split(";")[0] ?? "";
	expect(cookie).toContain("ozolu_bis_live_selection=");
	const connected = await settings(request(`${api}/settings`, cookie));
	expect(await connected.json()).toMatchObject({
		connected: true,
		cases: [{ id: "301" }],
	});
	expect(
		(await update(saveRequest({ operation: "selectCase", id: "999" }, cookie)))
			.status,
	).toBe(422);
	const selected = await update(
		saveRequest({ operation: "selectCase", id: "301" }, cookie),
	);
	cookie = selected.headers.get("set-cookie")?.split(";")[0] ?? "";
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: false,
	});
	const savedRound = await update(
		saveRequest({ operation: "selectRound", id: "401" }, cookie),
	);
	cookie = savedRound.headers.get("set-cookie")?.split(";")[0] ?? "";
	const saved = await settings(request(`${api}/settings`, cookie));
	expect(await saved.json()).toMatchObject({
		selectedCase: { id: "301" },
		selectedRound: { id: "401" },
	});
	expect(mockListRounds).toHaveBeenCalledWith("live-access", "301");
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: true,
		scope: "production:301:401",
		destination: "301 · Authorized case · Authorized round",
	});
	expect(
		(
			await diaryPost(
				new Request(api, {
					method: "POST",
					headers: { Origin: origin, Cookie: cookie },
					body: JSON.stringify({
						operation: "approve",
						link: { id: "row", BISId: "123" },
						approvers: [{ memberId: "10", memberType: "Person", level: 1 }],
					}),
				}),
			)
		).status,
	).toBe(403);
	const disconnected = await update(
		saveRequest({ operation: "disconnect" }, cookie),
	);
	expect(disconnected.headers.get("set-cookie")).toMatch(
		/ozolu_bis_live_selection=;.*Max-Age=0/i,
	);
	expect(mockExchange).not.toHaveBeenCalled();
	expect(mockUpsert).not.toHaveBeenCalled();
	expect(upstream).not.toHaveBeenCalled();
});

it("uses the case-wide journal only after BIS confirms there are no rounds", async () => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv/";
	mockEnsureToken.mockResolvedValue({ accessToken: "live-access" });
	mockListCases.mockResolvedValue([
		{ id: "301", constructionName: "Authorized case" },
	]);
	const started = await connect(request(`${api}/connect`));
	const selected = await update(
		saveRequest(
			{ operation: "selectCase", id: "301" },
			started.headers.get("set-cookie")?.split(";")[0],
		),
	);
	expect(selected.status).toBe(200);
	const cookie = selected.headers.get("set-cookie")?.split(";")[0];
	mockListRounds.mockRejectedValue(new Error("BIS rounds lookup failed"));
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: false,
	});

	mockListRounds.mockResolvedValue([]);
	expect(
		await (await settings(request(`${api}/settings`, cookie))).json(),
	).toMatchObject({
		connected: true,
		selectedCase: { id: "301" },
		selectedRound: null,
		rounds: [],
		message: expect.stringContaining("kopējo žurnālu"),
	});
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: true,
		scope: "production:301:case",
		destination: "301 · Authorized case · Kopējais žurnāls",
	});
	const staleRoundCookie = `ozolu_bis_live_selection=${encodeURIComponent(JSON.stringify({ userId: "test-owner", caseId: "301", roundId: "401" }))}`;
	expect(await (await status(request(api, staleRoundCookie))).json()).toEqual({
		enabled: false,
	});
	expect(upstream).not.toHaveBeenCalled();
});

it("uses the project's saved case and returns its copied BIS records only to the owner", async () => {
	process.env.BIS_BASE_URL = "https://bis.gov.lv/";
	mockEnsureToken.mockResolvedValue({ accessToken: "live-access" });
	mockSiteBisConfig.mockResolvedValue({ bisCaseId: "301" });
	mockListCases.mockResolvedValue([
		{ id: "301", constructionName: "Linked case" },
	]);
	mockListRounds.mockResolvedValue([]);
	mockCopies
		.mockResolvedValueOnce([
			{
				id: "copied-row",
				Date: new Date("2026-11-30T12:00:00Z"),
				Works: "Ceiling insulation",
				Location: "Basement",
				Amounts: 10,
				Units: "m2",
				Comments: "Example copied description",
				WorkersInvolved: 2,
				TimeInvolved: 3,
				evalMetadata: {
					ozoluStirnuCopy: {
						caseId: "301",
						recordId: "456",
						sourceId: "private-source-id",
					},
				},
			},
		])
		.mockResolvedValueOnce([
			{
				id: "private-source-id",
				evalMetadata: {
					prodevBisWorkLink: {
						caseId: "301",
						recordId: "456",
						number: "1",
						status: "approving",
					},
				},
			},
		]);
	const cookie = `ozolu_bis_live_selection=${encodeURIComponent(JSON.stringify({ userId: "test-owner", caseId: "777", roundId: "888" }))}`;
	mockUser = null;
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: false,
	});
	mockUser = "different-user";
	expect(await (await status(request(api, cookie))).json()).toEqual({
		enabled: false,
	});
	expect(mockCopies).not.toHaveBeenCalled();

	mockUser = "test-owner";
	expect(await (await status(request(api, cookie))).json()).toMatchObject({
		enabled: true,
		scope: "production:301:case",
		copiedWorks: [
			{
				id: "copied-row",
				date: "2026-11-30T12:00:00.000Z",
				work: "Ceiling insulation",
				location: "Basement",
				quantity: 10,
				unit: "m2",
				description: "Example copied description",
				bisId: "456",
				bisStatus: "approving",
				workers: 2,
				hours: 3,
			},
		],
	});
	expect(mockCopies).toHaveBeenCalledWith(
		expect.objectContaining({
			where: expect.objectContaining({
				siteId: DEMO_SITE_ID,
				evalMetadata: { path: ["ozoluStirnuCopy", "caseId"], equals: "301" },
			}),
			take: 5,
		}),
	);
});
