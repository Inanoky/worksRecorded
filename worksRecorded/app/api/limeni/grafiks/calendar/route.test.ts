/** @jest-environment node */
import { auth } from "googleapis/build/src/apis/calendar";
import { NextRequest } from "next/server";
import {
	calendarConfig,
	callbackPath,
	cookieName,
	scope,
	unseal,
} from "@/flows/default-construction/backend/limeni-calendar/auth";
import { GET as callback } from "./callback/route";
import { GET, POST } from "./route";

const mockUser = jest.fn(),
	mockScope = jest.fn(),
	mockSave = jest.fn(),
	mockSchedule = jest.fn(),
	mockSync = jest.fn();
jest.mock("@kinde-oss/kinde-auth-nextjs/server", () => ({
	getKindeServerSession: () => ({ getUser: mockUser }),
}));
jest.mock("@/flows/default-construction/backend/limeni-gantt", () => ({
	ganttScope: (id: string) => mockScope(id),
}));
jest.mock(
	"@/flows/default-construction/backend/limeni-calendar/schedule",
	() => ({ scheduleCalendarRefresh: (args: unknown) => mockSchedule(args) }),
);
jest.mock("@/flows/default-construction/backend/limeni-calendar/sync", () => ({
	connectCalendar: (...args: unknown[]) => mockSave(...args),
	syncCalendars: (id: string) => mockSync(id),
	calendarStatus: () => ({ connected: true }),
}));
const original = process.env;
const origin = "https://www.worksrecorded.com";
function post(action: string, source = origin) {
	return POST(
		new Request(`${origin}/api/limeni/grafiks/calendar`, {
			method: "POST",
			headers: { origin: source, "Content-Type": "application/json" },
			body: JSON.stringify({ action, userId: "somebody-else" }),
		}),
	);
}
function redirect(cookie: string, state: string) {
	return callback(
		new NextRequest(`${origin + callbackPath}?code=example&state=${state}`, {
			headers: { cookie: `${cookieName}=${cookie}` },
		}),
	);
}
beforeEach(() => {
	jest.clearAllMocks();
	process.env = {
		...original,
		LIMENI_CALENDAR_ORIGIN: origin,
		LIMENI_GOOGLE_CLIENT_ID: "id",
		LIMENI_GOOGLE_CLIENT_SECRET: "secret",
		LIMENI_CALENDAR_KEY: Buffer.alloc(32, 4).toString("base64"),
	};
	mockUser.mockResolvedValue({ id: "one" });
	mockScope.mockResolvedValue("valid");
});
afterEach(() => {
	process.env = original;
	jest.restoreAllMocks();
});

test("verifies the current Grafiks user, same origin and server configuration", async () => {
	expect((await post("connect", "https://other.example")).status).toBe(403);
	mockUser.mockResolvedValueOnce(null);
	expect((await GET()).status).toBe(403);
	mockScope.mockResolvedValueOnce(null);
	expect((await post("sync")).status).toBe(403);
	expect(mockSync).not.toHaveBeenCalled();
	expect((await post("sync")).status).toBe(200);
	expect(mockSync).toHaveBeenCalledWith("one");
	delete process.env.LIMENI_CALENDAR_KEY;
	expect(await (await GET()).json()).toEqual({ configured: false });
	expect((await post("connect")).status).toBe(503);
});
test("requests only app-created calendars with offline consent and exchanges a state-bound authorization once", async () => {
	const token = jest
		.spyOn(auth.OAuth2.prototype, "getToken")
		.mockImplementation(
			jest.fn().mockResolvedValue({
				tokens: { scope, refresh_token: "sample-token" },
			}),
		);
	const response = await post("connect");
	const url = new URL((await response.json()).url);
	const params = url.searchParams;
	expect(url.hostname).toBe("accounts.google.com");
	expect(params.get("scope")).toBe(scope);
	expect(params.get("access_type")).toBe("offline");
	expect(params.get("redirect_uri")).toBe(origin + callbackPath);
	expect(params.get("code_challenge_method")).toBe("S256");
	expect(params.get("code_challenge")).toBeTruthy();
	const cookie = response.cookies.get(cookieName);
	expect(cookie).toMatchObject({
		httpOnly: true,
		secure: true,
		sameSite: "lax",
		path: callbackPath,
	});
	const state = params.get("state");
	if (!cookie || !state) throw Error();
	await redirect(cookie.value, "wrong");
	mockUser.mockResolvedValueOnce({ id: "two" });
	await redirect(cookie.value, state);
	mockScope.mockResolvedValueOnce(null);
	await redirect(cookie.value, state);
	expect(token).not.toHaveBeenCalled();
	const success = await redirect(cookie.value, state);
	expect(success.headers.get("location")).toBe(
		`${origin}/dashboard/grafiks#calendar=linked`,
	);
	expect(success.headers.get("set-cookie")).toContain("Max-Age=0");
	expect(token).toHaveBeenCalledWith({
		code: "example",
		codeVerifier: expect.any(String),
	});
	const config = calendarConfig();
	if (!config) throw Error();
	const sealed = mockSave.mock.calls[0][1];
	expect(sealed).not.toContain("sample-token");
	expect(unseal(config, "one", "token", sealed)).toBe("sample-token");
	expect(() => unseal(config, "other", "token", sealed)).toThrow();
	expect(mockSchedule).toHaveBeenCalledWith({ userId: "one" });
});
