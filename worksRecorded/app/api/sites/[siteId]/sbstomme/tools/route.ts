import { getWorkspaceAccess } from "@/components/projects/workspace-access";
import { sbScope } from "@/components/projects/workspace-store";
import { sectionResponse } from "@/flows/sbstomme-construction/workspace-response";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { SB_STOMME_ORGANIZATION_ID } from "@/flows/default-construction/sb-stomme-inline-plan/model";
import { requireSbStommeDiaryAccess } from "@/flows/sbstomme-construction/diary-access";
import {
	bulkEditInventory,
	type InventoryActor,
	InventoryError,
	importInventory,
	previewInventory,
	readInventory,
	readInventoryHistory,
	saveInventoryTool,
	writeOffInventory,
} from "@/flows/sbstomme-construction/tool-inventory/data";
import {
	prepareToolPhoto,
	readToolPhoto,
} from "@/flows/sbstomme-construction/tool-inventory/inventory-photo";
import {
	toolBulkEditSchema,
	toolEditSchema,
	toolWriteOffSchema,
} from "@/flows/sbstomme-construction/tool-inventory/model";
import {
	canReviewToolTransfers,
	decideTransferRequest,
	listTransferRequests,
} from "@/flows/sbstomme-construction/tool-inventory/transfer-data";
import { transferDecisionSchema } from "@/flows/sbstomme-construction/tool-inventory/transfer-model";
import {
	MAX_IMPORT_BYTES,
	MAX_IMPORT_ROWS,
	readToolWorkbook,
} from "@/flows/sbstomme-construction/tool-inventory/workbook";
import { createPerfTrace } from "@/lib/observability/perf";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };
type Context = { params: Promise<{ siteId: string }> };

async function inventoryRequest<T>(
	context: Context,
	action: (
		db: Prisma.TransactionClient,
		actor: InventoryActor,
		siteId: string,
	) => Promise<T>,
	serializable = false,
) {
	const { siteId } = await context.params;
	const trace = createPerfTrace({
		route: "/api/sites/[siteId]/sbstomme/tools",
		siteId,
		category: "api",
	});
	try {
		const user = await requireUser().catch(() => null);
		if (!user?.id) throw new InventoryError(401, "Pieslēdzieties atkārtoti.");
		const result = await prisma.$transaction(
			async (db) => {
				let access: Awaited<ReturnType<typeof requireSbStommeDiaryAccess>>;
				try {
					access = await requireSbStommeDiaryAccess(db, siteId, user.id, trace);
				} catch (error) {
					if (
						error instanceof Error &&
						error.message === "Nav piekļuves projektam."
					)
						throw new InventoryError(403, error.message);
					throw error;
				}
				const actor = await db.user.findFirst({
					where: {
						id: user.id,
						organizationId: access.site.organizationId,
						status: "active",
					},
					select: { firstName: true, lastName: true, email: true },
				});
				if (!actor)
					throw new InventoryError(403, "Nav piekļuves instrumentu sarakstam.");
				return action(
					db,
					{
						organizationId: access.site.organizationId,
						userId: user.id,
						name:
							[actor.firstName, actor.lastName].filter(Boolean).join(" ") ||
							actor.email,
					},
					siteId,
				);
			},
			{
				timeout: 20_000,
				isolationLevel: serializable ? "Serializable" : "RepeatableRead",
			},
		);
		trace.end({ status: 200 });
		return result instanceof Response
			? result
			: Response.json(result, { headers });
	} catch (caught) {
		const error =
			caught instanceof Prisma.PrismaClientKnownRequestError &&
			caught.code === "P2034"
				? new InventoryError(409, "Saraksts ir mainīts. Mēģiniet vēlreiz.")
				: caught;
		const status = error instanceof InventoryError ? error.status : 503;
		trace.fail(error, { status });
		return Response.json(
			{
				error:
					error instanceof InventoryError
						? error.message
						: "Neizdevās apstrādāt instrumentu sarakstu.",
			},
			{ status, headers },
		);
	}
}

export async function GET(request: Request, context: Context) {
	const search = new URL(request.url).searchParams;
	const toolId = search.get("toolId");
	const scope = request.headers?.get?.("X-SB-Scope");
	if (scope) {
		const descriptor = await getWorkspaceAccess((await context.params).siteId);
		if (!descriptor.sbStomme || scope !== encodeURIComponent(sbScope(descriptor)))
			return new Response(null, { status: 403 });
	}
	return inventoryRequest(context, async (db, actor, siteId) => {
		const direct = actor.organizationId === SB_STOMME_ORGANIZATION_ID;
		if (toolId) {
			if (!z.string().uuid().safeParse(toolId).success)
				throw new InventoryError(400, "Nederīgs instrumenta ID.");
			const size = search.get("photo");
			if (size !== null) {
				if (!direct) throw new InventoryError(403, "Nav piekļuves foto.");
				return readToolPhoto(db, actor.organizationId, toolId, size);
			}
			return readInventoryHistory(db, actor.organizationId, toolId);
		}
		if (!direct && search.get("transferRequests") === "1")
			return { requests: await listTransferRequests(db, actor, siteId) };
		const inventory = await readInventory(db, actor);
		const result = direct ? { ...inventory, directInventory: true } : (await canReviewToolTransfers(db, actor, siteId))
			? {
					...inventory,
					transferRequestsEnabled: true,
				}
			: inventory;
		return scope ? sectionResponse(request, result) : result;
	});
}

export async function POST(request: Request, context: Context) {
	return inventoryRequest(context, async (db, actor) => {
		const form = await request.formData().catch(() => null);
		const file = form?.get("file");
		const mode = form?.get("mode");
		if (
			!(file instanceof File) ||
			!file.name.toLowerCase().endsWith(".xlsx") ||
			!file.size ||
			file.size > MAX_IMPORT_BYTES
		) {
			throw new InventoryError(400, "Izvēlieties .xlsx failu līdz 4 MB.");
		}
		let rows: ReturnType<typeof readToolWorkbook>;
		try {
			rows = readToolWorkbook(await file.arrayBuffer());
		} catch (error) {
			throw new InventoryError(
				400,
				error instanceof Error
					? error.message
					: "Neizdevās nolasīt Excel failu.",
			);
		}
		if (mode === "preview")
			return { rows: await previewInventory(db, actor, rows) };
		if (mode === "import") {
			let selection: unknown;
			try {
				selection = JSON.parse(String(form?.get("selection")));
			} catch {
				throw new InventoryError(400, "Nav derīga instrumentu atlase.");
			}
			const parsed = z
				.array(z.string().max(80))
				.min(1)
				.max(MAX_IMPORT_ROWS)
				.safeParse(selection);
			if (!parsed.success)
				throw new InventoryError(400, "Nav derīga instrumentu atlase.");
			return importInventory(db, actor, rows, parsed.data);
		}
		throw new InventoryError(400, "Nav derīga importa darbība.");
	});
}

export async function PATCH(request: Request, context: Context) {
	const multipart = request.headers
		.get("content-type")
		?.startsWith("multipart/form-data");
	const input = multipart ? null : await request.json().catch(() => null);
	return inventoryRequest(
		context,
		async (db, actor, siteId) => {
			if (multipart) {
				if (actor.organizationId !== SB_STOMME_ORGANIZATION_ID)
					throw new InventoryError(403, "Nav piekļuves foto.");
				const form = await request.formData().catch(() => null);
				let fields: unknown;
				try {
					fields = JSON.parse(String(form?.get("edit")));
				} catch {
					throw new InventoryError(400, "Pārbaudiet instrumenta datus.");
				}
				const edit = toolEditSchema.safeParse(fields);
				if (!edit.success)
					throw new InventoryError(400, "Pārbaudiet instrumenta datus.");
				const photo =
					form?.get("removePhoto") === "true"
						? null
						: await prepareToolPhoto(form?.get("photo") ?? null);
				return saveInventoryTool(db, actor, edit.data, undefined, photo);
			}
			if (input?.action === "decide-transfer") {
				const decision = transferDecisionSchema.safeParse(input);
				if (!decision.success)
					throw new InventoryError(400, "Nederīgs pārvietošanas lēmums.");
				return decideTransferRequest(db, actor, siteId, decision.data);
			}
			if (input?.action === "bulk") {
				const bulk = toolBulkEditSchema.safeParse(input);
				if (!bulk.success)
					throw new InventoryError(
						400,
						"Pārbaudiet atlasītos instrumentus un darbību.",
					);
				return bulkEditInventory(db, actor, bulk.data);
			}
			if (input?.action === "writeoff") {
				const writeOff = toolWriteOffSchema.safeParse(input);
				if (!writeOff.success)
					throw new InventoryError(
						400,
						"Atlasiet instrumentus un norādiet norakstīšanas iemeslu.",
					);
				return writeOffInventory(db, actor, writeOff.data);
			}
			const edit = toolEditSchema.safeParse(input);
			if (!edit.success)
				throw new InventoryError(400, "Pārbaudiet instrumenta datus.");
			return saveInventoryTool(db, actor, edit.data);
		},
		input?.action === "decide-transfer",
	);
}
