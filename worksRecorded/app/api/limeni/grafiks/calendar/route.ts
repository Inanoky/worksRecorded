import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { NextResponse } from "next/server";
import {
	beginConnection,
	calendarConfig,
	callbackPath,
	cookieName,
	lifetime,
} from "@/flows/default-construction/backend/limeni-calendar/auth";
import {
	calendarStatus,
	disconnectCalendar,
	syncCalendars,
} from "@/flows/default-construction/backend/limeni-calendar/sync";
import { ganttScope } from "@/flows/default-construction/backend/limeni-gantt";

export const maxDuration = 300;
const headers = { "Cache-Control": "private, no-store" };
const json = (value: unknown, status = 200) =>
	NextResponse.json(value, { status, headers });

async function currentUser() {
	const user = await getKindeServerSession().getUser();
	return user?.id && (await ganttScope(user.id)) ? user.id : null;
}

export async function GET() {
	const userId = await currentUser();
	if (!userId) return json({}, 403);
	if (!calendarConfig()) return json({ configured: false });
	try {
		return json({ configured: true, ...(await calendarStatus(userId)) });
	} catch {
		return json({}, 503);
	}
}

export async function POST(request: Request) {
	const origin = new URL(request.url).origin;
	if (
		request.headers.get("origin") !== origin ||
		request.headers.get("content-type")?.split(";")[0] !== "application/json"
	)
		return json({}, 403);
	const userId = await currentUser();
	if (!userId) return json({}, 403);
	const config = calendarConfig();
	if (!config) return json({ configured: false }, 503);
	const input = await request.json().catch(() => null);
	try {
		switch (input?.action) {
			case "connect": {
				if (origin !== config.origin)
					return json({ canonical: `${config.origin}/dashboard/grafiks` }, 409);
				const { url, cookie } = await beginConnection(config, userId);
				const response = json({ url });
				response.cookies.set(cookieName, cookie, {
					httpOnly: true,
					secure: origin.startsWith("https:"),
					sameSite: "lax",
					path: callbackPath,
					maxAge: lifetime,
				});
				return response;
			}
			case "disconnect": {
				const revoked = await disconnectCalendar(userId, config);
				return json({
					configured: true,
					...(await calendarStatus(userId)),
					revokeFailed: revoked === false,
				});
			}
			case "sync": {
				await syncCalendars(userId);
				return json({ configured: true, ...(await calendarStatus(userId)) });
			}
			default:
				return json({}, 400);
		}
	} catch {
		return json({}, 503);
	}
}
