import { getForma2CostShares } from "@/flows/default-construction/lib/forma2-analytics";
import type { Forma2ClientCosts } from "@/flows/default-construction/lib/forma2-client-costs";

export function deliveries(costs: Forma2ClientCosts) {
	const positions = new Map(costs.positions.map((p) => [p.id, p]));
	const allocations = new Map(
		costs.allocations
			.filter((a) => a.sourceType === "material")
			.map((a) => [a.sourceId, a]),
	);
	return costs.sources
		.filter((s) => s.type === "material")
		.map((source) => {
			const allocation = allocations.get(source.id);
			const shares = getForma2CostShares(source, allocation, positions);
			const position = shares
				.map((share) => positions.get(share.positionId)?.code)
				.join(", ");

			return {
				...source,
				position,
				cents:
					source.actualCost == null
						? null
						: Math.round(source.actualCost * 100),
				invoiceId: source.invoiceNumber
					? JSON.stringify([source.supplierName, source.invoiceNumber])
					: null,
			};
		});
}
export type Delivery = ReturnType<typeof deliveries>[number];
export type Invoice = {
	id: string;
	number: string;
	supplier: string;
	date: string | null;
	url: string | null;
	lines: Delivery[];
	cents: number;
};
export function invoices(costs: Forma2ClientCosts) {
	const byId = new Map<string, Invoice>();
	for (const line of deliveries(costs)) {
		if (!line.invoiceId || !line.invoiceNumber) continue;
		const { warehouse } = line as Delivery & {
			warehouse?: { invoiceDate?: string | null };
		};
		const entry: Invoice = byId.get(line.invoiceId) ?? {
			id: line.invoiceId,
			number: line.invoiceNumber,
			supplier: line.supplierName ?? "—",
			date:
				warehouse?.invoiceDate === undefined
					? line.date
					: warehouse.invoiceDate,
			url: null,
			lines: [],
			cents: 0,
		};
		entry.lines.push(line);
		entry.url ??= line.invoiceUrl ?? null;
		entry.cents += line.cents ?? 0;
		byId.set(entry.id, entry);
	}
	return [...byId.values()].sort((a, b) =>
		(b.date ?? "").localeCompare(a.date ?? ""),
	);
}
export function displayDate(date: string | null) {
	return date
		? new Date(date).toLocaleDateString("lv-LV", { timeZone: "Europe/Riga" })
		: "—";
}
