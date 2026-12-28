import { createHash } from "node:crypto";
import type { JournalDelta, JournalPage } from "./workspace-sync";

export function versionOf(data: unknown) {
	return createHash("sha256")
		.update(JSON.stringify(data))
		.digest("base64url")
		.slice(0, 22);
}

export function journalDelta(
	page: JournalPage,
	known: Record<string, string> = {},
) {
	const { rows, ...counts } = page;
	const revisions = Object.fromEntries(
		rows.map((row) => [row.id, versionOf(row)]),
	);
	const delta: JournalDelta = {
		...counts,
		order: rows.map((row) => row.id),
		changed: rows.filter((row) => known[row.id] !== revisions[row.id]),
	};
	return { delta, revisions };
}

export function sectionResponse(
	request: Request,
	data: unknown,
	journal?: JournalPage,
	known?: Record<string, string>,
) {
	const version = `"${versionOf(data)}"`;
	const headers = { "Cache-Control": "private, no-store", ETag: version };
	if (request.headers.get("If-None-Match") === version)
		return new Response(null, { status: 304, headers });
	return Response.json(journal ? journalDelta(journal, known) : data, {
		headers,
	});
}
