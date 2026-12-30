import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { type NextRequest, NextResponse } from "next/server";
import {
	calendarConfig,
	callbackPath,
	completeConnection,
	cookieName,
} from "@/flows/default-construction/backend/limeni-calendar/auth";
import { scheduleCalendarRefresh } from "@/flows/default-construction/backend/limeni-calendar/schedule";
import { connectCalendar } from "@/flows/default-construction/backend/limeni-calendar/sync";
import { ganttScope } from "@/flows/default-construction/backend/limeni-gantt";

export const maxDuration = 300;
export async function GET(request: NextRequest) {
	const config = calendarConfig();
	if (!config || request.nextUrl.origin !== config.origin)
		return new Response(null, { status: 400 });
	const finish = (result: string) => {
		const response = NextResponse.redirect(
			new URL(`/dashboard/grafiks#calendar=${result}`, config.origin),
			303,
		);
		response.headers.set("Cache-Control", "private, no-store");
		response.headers.set("Referrer-Policy", "no-referrer");
		response.cookies.set(cookieName, "", { path: callbackPath, maxAge: 0 });
		return response;
	};
	const cookie = request.cookies.get(cookieName)?.value;
	const params = request.nextUrl.searchParams;
	if (!cookie || params.has("error")) return finish("cancelled");
	try {
		const user = await getKindeServerSession().getUser();
		if (!user?.id || !(await ganttScope(user.id))) return finish("failed");
		const encrypted = await completeConnection(config, user.id, cookie, params);
		await connectCalendar(user.id, encrypted);
		await scheduleCalendarRefresh({ userId: user.id });
		return finish("linked");
	} catch {
		return finish("failed");
	}
}
