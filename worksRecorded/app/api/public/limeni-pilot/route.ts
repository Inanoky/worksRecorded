import { readLimitedBody } from "@/flows/default-construction/visual/share-body";
import {
	authenticate,
	pilotData,
	planImage,
} from "@/flows/default-construction/worker-report/pilot-data";
import {
	PilotError,
	publicFailure,
	sendPilot,
	setupPilot,
	verifiedTarget,
} from "@/flows/default-construction/worker-report/pilot-send";

export const runtime = "nodejs";
export const maxDuration = 120;
const headers = {
	"Cache-Control": "private, no-store",
	"X-Content-Type-Options": "nosniff",
	"X-Robots-Tag": "noindex",
};
function json(body: unknown, status = 200) {
	return Response.json(body, { status, headers });
}
function denied() {
	return json(
		{ error: "Testa saite nav derīga vai ir beidzies tās termiņš." },
		403,
	);
}
function failed(error: unknown) {
	return json(
		{ error: publicFailure(error) },
		error instanceof PilotError ? 409 : 503,
	);
}

export async function GET(request: Request) {
	const query = new URL(request.url).searchParams;
	const action = query.get("action");
	const config = authenticate(request, action === "setup");
	if (!config) return denied();
	try {
		if (action === "setup") return json(await setupPilot(config, false));
		if (action === "status") {
			await verifiedTarget(config);
			return json({ ready: true });
		}
		if (action !== "load" && action !== "floor") return denied();
		const { data, revision, pages } = await pilotData(config);
		if (action === "load") return json({ data, revision });
		const index = query.get("index");
		if (
			!index ||
			!/^\d$/.test(index) ||
			!pages[Number(index)] ||
			query.get("revision") !== revision
		)
			return denied();
		const image = await planImage(pages[Number(index)]);
		return new Response(new Uint8Array(image), {
			headers: { ...headers, "content-type": "image/webp" },
		});
	} catch (error) {
		return failed(error);
	}
}

async function parseInput(request: Request) {
	try {
		const type = request.headers.get("content-type") ?? "";
		if (!type.startsWith("multipart/form-data;")) throw Error();
		const bytes = await readLimitedBody(request.body, 3750000);
		const form = await new Response(bytes, {
			headers: { "Content-Type": type },
		}).formData();
		const raw = form.get("payload");
		const photos = form.getAll("photos");
		if (
			typeof raw !== "string" ||
			raw.length > 40000 ||
			photos.length > 3 ||
			Array.from(form.keys()).length !== 1 + photos.length ||
			!photos.every(
				(photo): photo is File =>
					typeof photo !== "string" && photo.size <= 1100000,
			)
		)
			throw Error();
		return { payload: JSON.parse(raw) as unknown, photos };
	} catch {
		throw new PilotError("Pārbaudiet ievadītos datus un foto izmēru.");
	}
}

export async function POST(request: Request) {
	const url = new URL(request.url);
	const action = url.searchParams.get("action");
	if (
		request.headers.get("origin") !== url.origin ||
		(action !== "send" && action !== "setup")
	)
		return denied();
	const config = authenticate(request, action === "setup");
	if (!config) return denied();
	try {
		if (action === "setup") return json(await setupPilot(config, true));
		const { payload, photos } = await parseInput(request);
		return json(await sendPilot(config, payload, photos));
	} catch (error) {
		return failed(error);
	}
}
