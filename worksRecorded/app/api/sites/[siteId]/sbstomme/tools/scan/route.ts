import sharp from "sharp";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { readManagerActor } from "@/flows/sbstomme-construction/tool-inventory/manager-tools";
import { maxToolPhotoBytes } from "@/flows/sbstomme-construction/tool-inventory/model";
import { normalizePhotoSerials } from "@/flows/sbstomme-construction/tool-inventory/photo-model";
import {
	prepareToolPhoto,
	recognizeToolSerials,
} from "@/flows/sbstomme-construction/tool-inventory/photo-ocr";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

function fail(status: number, error: string) {
	return Response.json({ error }, { status, headers });
}

export async function POST(
	request: Request,
	context: { params: Promise<{ siteId: string }> },
) {
	const { siteId } = await context.params;
	const user = await requireUser().catch(() => null);
	if (!user?.id) return fail(401, "Pieslēdzieties atkārtoti.");
	if (
		!(await readManagerActor(
			prisma,
			SB_STOMME_ORGANIZATION_ID,
			siteId,
			user.id,
		))
	)
		return fail(403, "Nav piekļuves instrumentiem.");
	const size = Number(request.headers.get("content-length"));
	if (size > maxToolPhotoBytes) return fail(413, "Foto pārsniedz 4 MB.");
	if (request.headers.get("content-type") !== "image/jpeg")
		return fail(415, "Izvēlieties JPEG foto.");
	let bytes: Buffer;
	try {
		const input = Buffer.from(await request.arrayBuffer());
		if (input.length > maxToolPhotoBytes)
			return fail(413, "Foto pārsniedz 4 MB.");
		const meta = await sharp(input, { limitInputPixels: 40000000 }).metadata();
		if (meta.format !== "jpeg") return fail(415, "Nederīgs foto formāts.");
		bytes = await prepareToolPhoto(input);
	} catch {
		return fail(400, "Neizdevās nolasīt foto.");
	}
	try {
		const labels = await recognizeToolSerials([{ photo: 1, bytes }]);
		return Response.json(
			{
				serials: normalizePhotoSerials(
					labels.flatMap((label) => label.serials),
				),
			},
			{ headers },
		);
	} catch {
		return fail(
			503,
			"Neizdevās nolasīt etiķeti. Mēģiniet vēlreiz vai meklējiet manuāli.",
		);
	}
}
