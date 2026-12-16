"use server";

import { revalidatePath } from "next/cache";
import {
	getWarehousePhotoChanges,
	getWarehouseSupplierNames,
	normalizeWarehouseSupplierName,
	type WarehouseMaterialDetails,
	type WarehousePhotoEdit,
} from "@/lib/bis/warehouse-material-details";
import { normalizeWarehouseSourcePhoto } from "@/lib/bis/warehouse-source-photo-group";
import { canShowWarehouseSpendInsights } from "@/lib/bis/warehouse-spend-visibility";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";

export async function updateMaterialDetails(
	recordId: string,
	payload: WarehouseMaterialDetails,
	photoEdit?: WarehousePhotoEdit,
) {
	const trimmedName = payload.name?.trim() ?? null;
	const trimmedCostCode = payload.costCode?.trim() ?? null;
	const trimmedMeasurementUnit = payload.measurementUnit?.trim() ?? null;
	const trimmedSupplierName = normalizeWarehouseSupplierName(
		payload.supplierName,
	);

	if (trimmedName !== null && trimmedName.length === 0) {
		throw new Error("Material name is required.");
	}

	if (trimmedName !== null && trimmedName.length > 120) {
		throw new Error("Material name must be 120 characters or fewer.");
	}

	if (
		payload.cost != null &&
		(!Number.isFinite(payload.cost) ||
			payload.cost < 0 ||
			payload.cost > 10_000_000)
	) {
		throw new Error("Cost must be a number between 0 and 10000000.");
	}

	if (trimmedCostCode !== null && trimmedCostCode.length > 50) {
		throw new Error("Cost code must be 50 characters or fewer.");
	}

	if (trimmedMeasurementUnit !== null && trimmedMeasurementUnit.length > 20) {
		throw new Error("Units must be 20 characters or fewer.");
	}

	if (trimmedSupplierName !== null && trimmedSupplierName.length > 160) {
		throw new Error("Supplier name must be 160 characters or fewer.");
	}

	const data: WarehouseMaterialDetails = {};

	if ("name" in payload) data.name = trimmedName;
	if ("cost" in payload) data.cost = payload.cost ?? null;
	if ("materialDate" in payload)
		data.materialDate = payload.materialDate ?? null;
	if ("costCode" in payload) data.costCode = trimmedCostCode;
	if ("measurementUnit" in payload)
		data.measurementUnit = trimmedMeasurementUnit;
	if ("invoiceDate" in payload) data.invoiceDate = payload.invoiceDate ?? null;
	if ("supplierName" in payload) data.supplierName = trimmedSupplierName;

	if (!photoEdit) {
		await prisma.bISmaterialRecords.update({ where: { id: recordId }, data });
		return { success: true, relatedPhotoUpdatedCount: 0 };
	}

	const { siteId, positionCount } = photoEdit;
	const sourcePhoto = normalizeWarehouseSourcePhoto(photoEdit.sourcePhoto);
	if (!sourcePhoto || !Number.isSafeInteger(positionCount) || positionCount < 2)
		throw new Error("Invalid invoice photo group");

	const sharedChanges = getWarehousePhotoChanges(data, photoEdit.fields);
	if (Object.keys(sharedChanges).length === 0)
		throw new Error("Missing invoice changes");

	const { user, site } = await requireWarehouseProject(siteId, true);
	if (Object.hasOwn(sharedChanges, "supplierName"))
		await requireSupplierAccess(user.id, site.organizationId);

	const group = { siteId, sourcePhoto };
	const selectedChanges = { ...data };
	for (const field of photoEdit.fields) {
		if (Object.hasOwn(sharedChanges, field)) delete selectedChanges[field];
	}
	const relatedPhotoUpdatedCount = await prisma.$transaction(async (tx) => {
		const updated = await tx.bISmaterialRecords.updateMany({
			where: group,
			data: sharedChanges,
		});
		if (updated.count !== positionCount)
			throw new Error(
				"The invoice lines changed. Reopen the material and try again.",
			);
		await tx.bISmaterialRecords.update({
			where: { id: recordId, ...group },
			data: selectedChanges,
			select: { id: true },
		});
		return updated.count;
	});
	revalidatePath(`/dashboard/sites/${siteId}/BIS`);
	return { success: true, relatedPhotoUpdatedCount };
}

async function requireWarehouseProject(
	siteId: string,
	defaultConstruction = false,
) {
	const user = await requireUser();
	const site = await getAuthorizedProjectSite(user.id, siteId);
	if (!site) throw new Error("Project access denied");
	if (defaultConstruction) {
		const flow = await resolveFlowModuleKeyForRuntime({
			siteId,
			organizationId: site.organizationId,
		});
		if (flow !== FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION)
			throw new Error(
				"Invoice photo edits are available only for Default Construction",
			);
	}
	return { user, site };
}

async function requireSupplierAccess(
	userId: string,
	siteOrganizationId: string | null,
) {
	const user = await prisma.user.findUnique({
		where: { id: userId },
		select: { role: true },
	});
	if (
		!canShowWarehouseSpendInsights({ siteOrganizationId, userRole: user?.role })
	)
		throw new Error("Supplier access denied");
}

export async function getWarehouseSourcePhotoPositionCount(
	siteId: string,
	recordId: string,
) {
	await requireWarehouseProject(siteId, true);
	const record = await prisma.bISmaterialRecords.findFirst({
		where: { id: recordId, siteId },
		select: { sourcePhoto: true },
	});
	if (!record) throw new Error("Material record not found");
	const sourcePhoto = normalizeWarehouseSourcePhoto(record.sourcePhoto);
	if (!sourcePhoto) return { positionCount: 0 };
	const positionCount = await prisma.bISmaterialRecords.count({
		where: { siteId, sourcePhoto },
	});
	return { positionCount };
}

export async function loadWarehouseSupplierNames(siteId: string) {
	const { user, site } = await requireWarehouseProject(siteId);
	await requireSupplierAccess(user.id, site.organizationId);
	const suppliers = await prisma.bISmaterialRecords.groupBy({
		by: ["supplierName"],
		where: { siteId, supplierName: { not: null } },
		orderBy: { supplierName: "asc" },
	});
	return getWarehouseSupplierNames(
		suppliers.map(({ supplierName }) => supplierName),
	);
}
