import { Calculator, HardHat, ShieldCheck } from "lucide-react";
import { DEMO_ORGANIZATION_ID, DEMO_SITE_ID } from "@/flows/demo/constants";
import { windowTotal } from "@/flows/demo/windows";

const buvconsultId = "b43abb39-2ab6-4df4-8b1e-6a010b7dec70";
const stages = [
	{
		label: "Pārdošana",
		Icon: Calculator,
		color: "bg-amber-50 text-amber-900 ring-amber-200",
	},
	{
		label: "Būvniecība",
		Icon: HardHat,
		color: "bg-emerald-50 text-emerald-800 ring-emerald-200",
	},
	{
		label: "Garantija",
		Icon: ShieldCheck,
		color: "bg-sky-50 text-sky-900 ring-sky-200",
	},
] as const;

export function buvconsultProjectStage(
	organizationId: string | null,
	site: { id: string; organizationId: string | null },
) {
	if (organizationId !== buvconsultId) return null;
	const ozolu =
		site.id === DEMO_SITE_ID && site.organizationId === DEMO_ORGANIZATION_ID;
	if (!ozolu && site.organizationId !== buvconsultId) return null;
	let seed = 2166136261;
	for (const character of site.id)
		seed = Math.imul(seed ^ character.charCodeAt(0), 16777619);
	const hash = seed >>> 0;
	return {
		...stages[hash % stages.length],
		amountCents: ozolu
			? 1_081_201 + windowTotal
			: (50_000 + (hash % 39501) * 50) * 100,
	};
}

export function BuvconsultStageBadge({
	stage,
}: {
	stage: (typeof stages)[number];
}) {
	return (
		<span
			className={`absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium shadow-sm ring-1 ring-inset ${stage.color}`}
		>
			<stage.Icon aria-hidden="true" className="size-3.5" />
			{stage.label}
		</span>
	);
}

const euro = new Intl.NumberFormat("lv-LV", {
	style: "currency",
	currency: "EUR",
});
export function BuvconsultProjectAmount({ cents }: { cents: number }) {
	return (
		<div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
			<span className="text-xs text-muted-foreground">Projekta summa</span>
			<span className="text-base font-semibold tabular-nums">
				{euro.format(cents / 100)}
			</span>
		</div>
	);
}
