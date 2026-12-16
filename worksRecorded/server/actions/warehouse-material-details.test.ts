import { revalidatePath } from "next/cache";
import { canShowWarehouseSpendInsights } from "@/lib/bis/warehouse-spend-visibility";
import { resolveFlowModuleKeyForRuntime } from "@/lib/flows/resolve-flow-module-server";
import { FLOW_MODULE_KEYS } from "@/lib/flows/types";
import { getAuthorizedProjectSite } from "@/lib/projects/authorized-project-site";
import { prisma } from "@/lib/utils/db";
import { requireUser } from "@/lib/utils/requireUser";
import {
	loadWarehouseSupplierNames,
	updateMaterialDetails,
} from "./warehouse-material-details";

jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/bis/warehouse-spend-visibility", () => ({
	canShowWarehouseSpendInsights: jest.fn(),
}));
jest.mock("@/lib/flows/resolve-flow-module-server", () => ({
	resolveFlowModuleKeyForRuntime: jest.fn(),
}));
jest.mock("@/lib/projects/authorized-project-site", () => ({
	getAuthorizedProjectSite: jest.fn(),
}));
jest.mock("@/lib/utils/requireUser", () => ({ requireUser: jest.fn() }));
jest.mock("@/lib/utils/db", () => ({
	prisma: {
		$transaction: jest.fn(),
		bISmaterialRecords: {
			groupBy: jest.fn(),
			update: jest.fn(),
			updateMany: jest.fn(),
		},
		user: { findUnique: jest.fn() },
	},
}));

const sourcePhoto = "https://example.test/invoice.pdf";
const invoice = {
	siteId: "site",
	sourcePhoto,
	positionCount: 5,
	fields: ["supplierName"],
} as const;

beforeEach(() => {
	jest.resetAllMocks();
	jest.mocked(requireUser).mockResolvedValue({ id: "manager" } as never);
	jest
		.mocked(getAuthorizedProjectSite)
		.mockResolvedValue({ organizationId: "org" } as never);
	jest
		.mocked(resolveFlowModuleKeyForRuntime)
		.mockResolvedValue(FLOW_MODULE_KEYS.DEFAULT_CONSTRUCTION);
	jest.mocked(canShowWarehouseSpendInsights).mockReturnValue(true);
	jest
		.mocked(prisma.$transaction)
		.mockImplementation(async (run) => run(prisma));
});

it("lists normalized supplier names across the project without page or cost filters", async () => {
	jest
		.mocked(prisma.bISmaterialRecords.groupBy)
		.mockResolvedValue([
			{ supplierName: "  SIA   Piegāde  " },
			{ supplierName: "sia piegāde" },
			{ supplierName: "Vecais piegādātājs" },
			{ supplierName: " " },
		] as never);
	await expect(loadWarehouseSupplierNames("site")).resolves.toEqual([
		"SIA Piegāde",
		"Vecais piegādātājs",
	]);
	expect(prisma.bISmaterialRecords.groupBy).toHaveBeenCalledWith({
		by: ["supplierName"],
		where: { siteId: "site", supplierName: { not: null } },
		orderBy: { supplierName: "asc" },
	});
});

it("updates the selected material and the four sibling lines in one transaction", async () => {
	const materials = Array.from({ length: 7 }, (_, index) => ({
		id: `line-${index}`,
		siteId: index === 6 ? "another-site" : "site",
		sourcePhoto: index === 5 ? "https://example.test/other.pdf" : sourcePhoto,
		name: "Material",
		cost: 100,
		supplierName: "Old supplier",
	}));
	jest
		.mocked(prisma.bISmaterialRecords.update)
		.mockImplementation(({ where, data }) => {
			const row = materials.find(
				(item) =>
					item.id === where.id &&
					item.siteId === where.siteId &&
					item.sourcePhoto === where.sourcePhoto,
			);
			if (!row) throw new Error("Missing material");
			Object.assign(row, data);
			return Promise.resolve(row) as never;
		});
	jest
		.mocked(prisma.bISmaterialRecords.updateMany)
		.mockImplementation(({ where, data }) => {
			const rows = materials.filter(
				(row) =>
					row.siteId === where?.siteId &&
					row.sourcePhoto === where?.sourcePhoto,
			);
			for (const row of rows) Object.assign(row, data);
			return Promise.resolve({ count: rows.length }) as never;
		});

	await expect(
		updateMaterialDetails(
			"line-0",
			{ supplierName: " New  supplier ", name: "Corrected", cost: 200 },
			{ ...invoice, fields: ["supplierName"] },
		),
	).resolves.toEqual({ success: true, relatedPhotoUpdatedCount: 5 });

	expect(prisma.$transaction).toHaveBeenCalledTimes(1);
	expect(materials.map((row) => row.supplierName)).toEqual([
		"New supplier",
		"New supplier",
		"New supplier",
		"New supplier",
		"New supplier",
		"Old supplier",
		"Old supplier",
	]);
	expect(materials[0]).toMatchObject({ name: "Corrected", cost: 200 });
	expect(materials[1]).toMatchObject({ name: "Material", cost: 100 });
	expect(revalidatePath).toHaveBeenCalledWith("/dashboard/sites/site/BIS");
});

it("edits one line when invoice-wide changes are omitted", async () => {
	await updateMaterialDetails("line-0", { supplierName: "New supplier" });
	expect(prisma.bISmaterialRecords.update).toHaveBeenCalledWith({
		where: { id: "line-0" },
		data: { supplierName: "New supplier" },
	});
	expect(prisma.$transaction).not.toHaveBeenCalled();
});

it("keeps the existing date-only behavior when only a date is selected", async () => {
	const invoiceDate = new Date("2026-12-01T00:00:00.000Z");
	jest
		.mocked(prisma.bISmaterialRecords.updateMany)
		.mockResolvedValue({ count: 5 });
	await updateMaterialDetails(
		"line-0",
		{ invoiceDate, materialDate: null, supplierName: "New supplier" },
		{ ...invoice, fields: ["invoiceDate"] },
	);
	expect(prisma.bISmaterialRecords.updateMany).toHaveBeenCalledWith({
		where: { siteId: "site", sourcePhoto },
		data: { invoiceDate },
	});
	expect(canShowWarehouseSpendInsights).not.toHaveBeenCalled();
});

it("rejects a project access failure before reading supplier names or writing a group", async () => {
	jest.mocked(getAuthorizedProjectSite).mockResolvedValue(null);
	await expect(loadWarehouseSupplierNames("site")).rejects.toThrow(
		"Project access denied",
	);
	await expect(
		updateMaterialDetails(
			"line-0",
			{ supplierName: "New supplier" },
			{ ...invoice, fields: ["supplierName"] },
		),
	).rejects.toThrow("Project access denied");
	expect(prisma.bISmaterialRecords.groupBy).not.toHaveBeenCalled();
	expect(prisma.$transaction).not.toHaveBeenCalled();
});

it("rolls back the group save if its size changed since the dialog opened", async () => {
	jest
		.mocked(prisma.bISmaterialRecords.updateMany)
		.mockResolvedValue({ count: 6 });
	await expect(
		updateMaterialDetails(
			"line-0",
			{ supplierName: "New supplier" },
			{ ...invoice, fields: ["supplierName"] },
		),
	).rejects.toThrow("The invoice lines changed");
	expect(revalidatePath).not.toHaveBeenCalled();
});
