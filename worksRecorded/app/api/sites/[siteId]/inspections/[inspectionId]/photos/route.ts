import { z } from "zod";
import { approvedActor } from "@/flows/sbstomme-construction/access";
import {
	inspectionDiarySelect,
	mapInspectionDiaryRow,
	type SbStommeInspectionDiaryRow,
} from "@/flows/sbstomme-construction/inspection-diary-read";
import { inspectionWeek } from "@/flows/sbstomme-construction/inspection-fields";
import {
	deleteWorkFormPhotos,
	type StoredWorkFormPhoto,
	uploadInspectionPhoto,
} from "@/flows/sbstomme-construction/work-form-photos";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ siteId: string; inspectionId: string }> },
) {
	const url = new URL(request.url);
	if (request.headers.get("origin") !== url.origin)
		return new Response(null, { status: 403 });
	const [{ siteId, inspectionId }, user] = await Promise.all([
		params,
		requireUser(),
	]);
	if (!z.string().uuid().safeParse(inspectionId).success)
		return new Response(null, { status: 404 });
	const access = await approvedActor(prisma, siteId, {
		kind: "user",
		id: user.id,
	});
	if (!access || access.actor.role === "worker")
		return new Response(null, { status: 404 });
	const where = {
		id: inspectionId,
		siteId,
		organizationId: access.organizationId,
	};
	const report = await prisma.sbStommeInspection.findFirst({
		where,
		select: { inspectionDate: true, photos: true },
	});
	if (!report) return new Response(null, { status: 404 });
	const week = inspectionWeek(report.inspectionDate.toISOString().slice(0, 10))
		.start.toISOString()
		.slice(0, 10);
	const path = `/dashboard/sites/${siteId}/inspections`;
	const wantsJson = request.headers.get("accept")?.includes("application/json");
	const go = (notice: string, row?: SbStommeInspectionDiaryRow) =>
		wantsJson
			? row
				? Response.json({ ok: true, row })
				: Response.json(
						{ ok: false, notice },
						{ status: notice === "conflict" ? 409 : 400 },
					)
			: Response.redirect(
					new URL(`${path}?week=${week}&notice=${notice}#${inspectionId}`, url),
					303,
				);
	const input = await request.formData();
	const file = input.get("photo");
	if (report.photos.length >= 6) return go("photo-limit");
	if (!(file instanceof File) || !file.size || file.size > 3 * 1024 * 1024)
		return go("photo-invalid");
	let photo: StoredWorkFormPhoto | undefined;
	try {
		photo = await uploadInspectionPhoto(file, AbortSignal.timeout(8000));
		const result = await prisma.$transaction(
			async (db) => {
				const current = await approvedActor(
					db,
					siteId,
					{ kind: "user", id: user.id },
					access.organizationId,
				);
				if (!current || current.actor.role === "worker") return false;
				const existing = await db.sbStommeInspection.findFirst({
					where,
					select: { photos: true },
				});
				if (!existing || existing.photos.length >= 6 || !photo) return false;
				return db.sbStommeInspection.update({
					where,
					data: {
						photos: { push: photo.url },
						approvedAt: null,
						approvedBy: null,
					},
					select: inspectionDiarySelect,
				});
			},
			{ isolationLevel: "Serializable" },
		);
		if (!result) {
			await deleteWorkFormPhotos([photo]);
			return go("conflict");
		}
		return go("photo-saved", mapInspectionDiaryRow(result, true));
	} catch (error) {
		if (photo) {
			const saved = await prisma.sbStommeInspection
				.findFirst({ where, select: { photos: true } })
				.catch(() => undefined);
			if (saved !== undefined && !saved?.photos.includes(photo.url))
				await deleteWorkFormPhotos([photo]);
		}
		console.error("SB Stomme inspection photo failed", {
			type: error instanceof Error ? error.name : "Unknown",
		});
		return go("photo-invalid");
	}
}
