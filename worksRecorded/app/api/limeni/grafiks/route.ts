import { createHash } from "node:crypto";
import { getKindeServerSession } from "@kinde-oss/kinde-auth-nextjs/server";
import { revalidatePath } from "next/cache";
import { scheduleCalendarRefresh } from "@/flows/default-construction/backend/limeni-calendar/schedule";
import {
	ganttScope,
	saveGantt,
} from "@/flows/default-construction/backend/limeni-gantt";
import { readGantt } from "@/flows/default-construction/backend/limeni-gantt-data";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
	const user = await getKindeServerSession().getUser();
	if (!user) return new Response(null, { status: 401, headers });
	const scope = await ganttScope(user.id);
	if (!scope) return new Response(null, { status: 403, headers });
	const data = await readGantt();
	const etag =
		'"' +
		createHash("sha256")
			.update(JSON.stringify([scope, data]))
			.digest("hex") +
		'"';
	const responseHeaders = { ...headers, ETag: etag };
	return request.headers.get("If-None-Match") === etag
		? new Response(null, { status: 304, headers: responseHeaders })
		: Response.json({ scope, data }, { headers: responseHeaders });
}

export async function POST(request: Request) {
	if (
		request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
		(request.headers.has("origin") &&
			request.headers.get("origin") !== new URL(request.url).origin)
	)
		return new Response(null, { status: 403, headers });
	const user = await getKindeServerSession().getUser();
	if (!user) return new Response(null, { status: 401, headers });
	if (!(await ganttScope(user.id)))
		return new Response(null, { status: 403, headers });
	try {
		const input = await request.json();
		await saveGantt(user.id, input);
		await scheduleCalendarRefresh({ siteId: input.siteId });
		revalidatePath(`/dashboard/sites/${input.siteId}/izpildshemas`);
		return new Response(null, { status: 204, headers });
	} catch {
		return Response.json(
			{
				error:
					"Grafiku neizdevās saglabāt. Pārbaudiet termiņus un atjaunojiet datus.",
			},
			{ status: 409, headers },
		);
	}
}
