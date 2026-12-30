import "server-only";
import { createHash } from "node:crypto";
import type { calendar_v3 } from "googleapis/build/src/apis/calendar";
import { LIMENI_ORGANIZATION_ID } from "../../lib/diary-photos";
import type { GanttTask } from "../../planner/master";

export type CalendarTask = Pick<
	GanttTask,
	| "id"
	| "siteId"
	| "work"
	| "location"
	| "startDate"
	| "endDate"
	| "drawingId"
	| "quantity"
	| "unit"
	| "contact"
	| "crew"
> & { project: string };
type Entry = calendar_v3.Schema$Event;
type Calendar = calendar_v3.Calendar;
const requestOptions = { timeout: 12000, retry: false };
const sendUpdates = "none" as const;
const format = new Intl.NumberFormat("lv-LV", { maximumFractionDigits: 2 });
const escapeText = (value: string) =>
	value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;");
export function calendarFeed(userId: string) {
	return createHash("sha256")
		.update(JSON.stringify(["grafiks", LIMENI_ORGANIZATION_ID, userId]))
		.digest("hex");
}

export function asEvent(plan: CalendarTask, feed: string, origin: string) {
	const end = new Date(`${plan.endDate}T00:00:00Z`);
	if (plan.startDate > plan.endDate) throw Error("Invalid schedule");
	end.setUTCDate(end.getUTCDate() + 1);
	const link = plan.drawingId
		? `${origin}/dashboard/sites/${encodeURIComponent(plan.siteId)}/izpildshemas#drawing=${encodeURIComponent(plan.drawingId)}&plan=${encodeURIComponent(plan.id)}`
		: `${origin}/dashboard/grafiks`;
	const unit = plan.unit === "m2" ? "m²" : plan.unit;
	const lines = [
		plan.location && `Vieta: ${plan.location}`,
		`Apjoms: ${format.format(plan.quantity)} ${unit}`,
		plan.crew
			? `Brigāde: ${plan.crew}`
			: plan.contact && `Atbildīgais: ${plan.contact}`,
	]
		.filter((value): value is string => !!value)
		.map(escapeText);
	return {
		summary: `${plan.project} – ${plan.work}`,
		location: plan.project,
		description: [...lines, "", escapeText(link)].join("\n"),
		start: { date: plan.startDate },
		end: { date: end.toISOString().slice(0, 10) },
		transparency: "transparent",
		extendedProperties: { private: { wrFeed: feed, wrPlan: plan.id } },
	} satisfies Entry;
}

export async function resolveCalendar(api: Calendar, id: string | null) {
	if (id) {
		try {
			await api.calendars.get({ calendarId: id, fields: "id" }, requestOptions);
			return id;
		} catch (error) {
			const status = (error as { response?: { status: number } })?.response
				?.status;
			if (status !== 404 && status !== 410) throw error;
		}
	}
	const { data } = await api.calendars.insert(
		{
			requestBody: {
				summary: "LĪMENI – Darbu grafiks",
				description:
					"Visi Līmeni plānotie darbi. Izmaiņas veiciet WorksRecorded sadaļā Grafiks.",
				timeZone: "Europe/Riga",
			},
		},
		requestOptions,
	);
	if (!data.id) throw Error("Calendar was not created");
	return data.id;
}

function differs(existing: Entry, next: ReturnType<typeof asEvent>) {
	return (
		existing.summary !== next.summary ||
		existing.description !== next.description ||
		existing.location !== next.location ||
		existing.start?.date !== next.start.date ||
		existing.end?.date !== next.end.date ||
		existing.transparency !== next.transparency
	);
}

export async function syncEvents(
	api: Calendar,
	calendarId: string,
	feed: string,
	origin: string,
	tasks: CalendarTask[],
	deadline: number,
) {
	const desired = new Map(tasks.map((t) => [t.id, asEvent(t, feed, origin)]));
	const removed: string[] = [];
	const existing = new Map<string, Entry>();
	const check = () => {
		if (Date.now() > deadline) throw Error("Calendar time budget reached");
	};
	let pageToken: string | undefined;
	do {
		check();
		const { data } = await api.events.list(
			{
				calendarId,
				privateExtendedProperty: [`wrFeed=${feed}`],
				pageToken,
				maxResults: 2500,
				showDeleted: false,
				fields:
					"nextPageToken,items(id,summary,description,location,start,end,transparency,extendedProperties,status)",
			},
			requestOptions,
		);
		for (const entry of data.items ?? []) {
			const properties = entry.extendedProperties?.private;
			if (
				!entry.id ||
				entry.status === "cancelled" ||
				properties?.wrFeed !== feed ||
				!properties.wrPlan
			)
				continue;
			if (!desired.has(properties.wrPlan) || existing.has(properties.wrPlan))
				removed.push(entry.id);
			else existing.set(properties.wrPlan, entry);
		}
		pageToken = data.nextPageToken || undefined;
	} while (pageToken);
	for (const [id, requestBody] of desired) {
		check();
		const current = existing.get(id);
		if (!current?.id)
			await api.events.insert(
				{ calendarId, requestBody, sendUpdates },
				requestOptions,
			);
		else if (differs(current, requestBody))
			await api.events.patch(
				{ calendarId, eventId: current.id, requestBody, sendUpdates },
				requestOptions,
			);
	}
	for (const eventId of removed) {
		check();
		await api.events.delete(
			{ calendarId, eventId, sendUpdates },
			requestOptions,
		);
	}
	return desired.size;
}
