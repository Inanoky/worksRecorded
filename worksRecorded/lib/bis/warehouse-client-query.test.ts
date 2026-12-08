import {
	buildClientWarehouseSpendInsights,
	type ClientWarehouseMaterialRow,
	queryClientWarehouseMaterials,
} from "./warehouse-client-query";
import {
	buildClientWarehouseInvoicePage,
	getClientWarehouseInvoiceRows,
} from "./warehouse-invoice-client";
import { WAREHOUSE_SUPPLIER_FILTER_MISSING } from "./warehouse-supplier-filter";

const rows: ClientWarehouseMaterialRow[] = [
	{
		id: "a",
		name: "Concrete",
		quantity: 2,
		categoryId: "configured",
		categoryName: "Concrete",
		measurementUnit: "m3",
		cost: 20,
		invoiceNr: "INV-1",
		invoiceDate: new Date("2026-01-10T00:00:00.000Z"),
		materialDate: new Date("2026-01-11T00:00:00.000Z"),
		supplierName: "Supplier A",
		importBatchId: "batch-1",
		sourcePhoto: "invoice.pdf",
		BISId: null,
		bisStatus: null,
		createdAt: new Date("2026-01-12T00:00:00.000Z"),
		forma2PositionId: "position-b",
	},
	{
		id: "b",
		name: "Sand",
		quantity: 1,
		categoryId: null,
		categoryName: null,
		measurementUnit: "kg",
		cost: 10,
		invoiceNr: "INV-1",
		invoiceDate: new Date("2026-01-10T00:00:00.000Z"),
		materialDate: new Date("2026-01-09T00:00:00.000Z"),
		supplierName: "Supplier A",
		importBatchId: "batch-1",
		sourcePhoto: "invoice.pdf",
		BISId: "bis-1",
		bisStatus: "approved",
		createdAt: new Date("2026-01-11T00:00:00.000Z"),
		forma2PositionId: "position-a",
	},
	{
		id: "c",
		name: "Pump",
		quantity: 3,
		categoryId: null,
		categoryName: null,
		measurementUnit: "h",
		cost: 30,
		invoiceNr: "INV-2",
		invoiceDate: new Date("2026-02-10T00:00:00.000Z"),
		materialDate: null,
		supplierName: "Supplier B",
		importBatchId: null,
		sourcePhoto: "invoice-2.pdf",
		BISId: null,
		bisStatus: null,
		createdAt: new Date("2026-02-11T00:00:00.000Z"),
		forma2PositionId: null,
	},
];

it("filters, sorts and paginates the complete client snapshot", () => {
	const result = queryClientWarehouseMaterials(
		rows,
		{
			supplierName: "Supplier A",
			status: "unsent",
			sortBy: "cost_desc",
			page: 1,
			pageSize: 1,
		},
		{
			showSpendInsights: true,
		},
	);

	expect(result.rows.map((row) => row.id)).toEqual(["a"]);
	expect(result.totalCount).toBe(1);
	expect(result.totalCost).toBe(20);
	expect(result.spendInsights?.supplierTotals).toEqual([
		{ key: "supplier a", label: "Supplier A", totalCost: 20, count: 1 },
	]);
});

it("filters missing suppliers across all snapshot rows and invoice groups", () => {
	const missingRows = [
		...rows,
		{
			...rows[0],
			id: "missing-null",
			invoiceNr: "M-1",
			supplierName: null,
			importBatchId: "missing-batch-1",
			cost: 5,
		},
		{
			...rows[0],
			id: "missing-empty",
			invoiceNr: "M-2",
			supplierName: "",
			importBatchId: "missing-batch-2",
			cost: 7,
		},
	];
	const query = { supplierName: WAREHOUSE_SUPPLIER_FILTER_MISSING };
	const result = queryClientWarehouseMaterials(
		missingRows,
		{ ...query, page: 2, pageSize: 1 },
		{ showSpendInsights: true },
	);
	expect(result.totalCount).toBe(2);
	expect(result.totalCost).toBe(12);
	expect(result.rows).toHaveLength(1);
	expect(result.allRows.map((row) => row.id).sort()).toEqual([
		"missing-empty",
		"missing-null",
	]);
	const invoices = buildClientWarehouseInvoicePage(missingRows, query);
	expect(invoices.totalCount).toBe(2);
	expect(
		invoices.invoices.map((invoice) => invoice.invoiceNumber).sort(),
	).toEqual(["M-1", "M-2"]);
	expect(
		queryClientWarehouseMaterials(
			missingRows,
			{ ...query, invoiceNumber: "M-1" },
			{ showSpendInsights: false },
		).rows.map((row) => row.id),
	).toEqual(["missing-null"]);
	expect(
		queryClientWarehouseMaterials(missingRows, {}, { showSpendInsights: false })
			.totalCount,
	).toBe(missingRows.length);
});

it("finds a linked material by ID even when another draft has the same name", () => {
	const target = {
		...rows[0],
		id: "4a226842-d925-4512-9fd8-4efb9465d615",
		quantity: null,
	};
	expect(
		queryClientWarehouseMaterials(
			[rows[0], target],
			{ search: target.id },
			{ showSpendInsights: false },
		).rows,
	).toEqual([target]);
});

it("sorts Forma 2 positions locally and keeps unassigned rows last", () => {
	const result = queryClientWarehouseMaterials(
		rows,
		{
			sortBy: "forma2Position_asc",
		},
		{
			showSpendInsights: false,
			forma2Positions: [
				{ id: "position-a", code: "A" },
				{ id: "position-b", code: "B" },
			],
		},
	);

	expect(result.rows.map((row) => row.id)).toEqual(["b", "a", "c"]);
});

it("builds spend insights and invoice groups without server requests", () => {
	expect(buildClientWarehouseSpendInsights(rows).monthlyTotals).toEqual([
		{ key: "2026-02", label: "2026-02", totalCost: 30, count: 1 },
		{ key: "2026-01", label: "2026-01", totalCost: 30, count: 2 },
	]);

	const page = buildClientWarehouseInvoicePage(rows, {}, { limit: 1 });
	expect(page.totalCount).toBe(2);
	expect(page.invoices[0]).toMatchObject({
		invoiceNumber: "INV-2",
		itemCount: 1,
	});
	expect(page.nextOffset).toBe(1);

	const batchRows = getClientWarehouseInvoiceRows(rows, {
		type: "batch",
		value: "batch-1",
	});
	expect(batchRows.map((row) => row.id)).toEqual(["b", "a"]);
});
