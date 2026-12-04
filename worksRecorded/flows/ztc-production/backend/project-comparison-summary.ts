import {
	parseZtcLaborNormNumber,
	readZtcLaborNormFromMetadata,
} from "@/flows/ztc-production/lib/ztc-labor-norm";
import {
	emptyZtcComparisonTotals,
	type ZtcComparisonProject,
	type ZtcComparisonSummary,
	type ZtcComparisonTask,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import {
	resolveZtcRateTaskForRow,
	type ZtcRateProject,
} from "@/flows/ztc-production/lib/ztc-rate-resolver";
import { normalizeZtcRateUnit } from "@/flows/ztc-production/lib/ztc-rate-units";
import { buildZtcScopeSummary } from "@/flows/ztc-production/lib/ztc-scope-summary";
import {
	getZtcPayrollValues,
	isZtcAdditionalDetailsRow,
	isZtcAdditionalWorkRow,
	isZtcQualityRow,
	parseZtcPayrollNumber,
	type ZtcDiaryRow,
} from "@/flows/ztc-production/lib/ztc-site-diary-utils";
import { getZtcTaskIdentityKey } from "@/flows/ztc-production/lib/ztc-task-identity";
import { cleanZtcWorkName } from "@/flows/ztc-production/lib/ztc-work-name-cleanup";

function normalizeUnit(value: unknown) {
	const unit = String(value ?? "")
		.trim()
		.toLowerCase();
	if (["m²", "m2"].includes(unit)) return "m2";
	if (["m³", "m3"].includes(unit)) return "m3";
	return unit ? (normalizeZtcRateUnit(unit, "m2") === "st" ? "st" : unit) : "?";
}

type TaskGroup = {
	value: Omit<ZtcComparisonTask, "summary">;
	rows: ZtcDiaryRow[];
};

type ProjectGroup = {
	name: string;
	rows: ZtcDiaryRow[];
	tasks: Map<string, TaskGroup>;
	additionalHours: number;
	additionalPay: number;
};

function scopeSummary(
	rows: ZtcDiaryRow[],
	rates: ZtcRateProject[],
	projectName: string,
): ZtcComparisonSummary {
	const summary = buildZtcScopeSummary(rows, rates, { projectName });
	if (!summary) throw new Error("Nav norādīts salīdzināmais projekts.");
	return {
		elementM2: summary.elementM2,
		technicalHours: summary.technicalHours,
		hours: summary.hours,
		money: summary.money,
		costPerM2: summary.costPerM2,
		laborNormTotal: summary.laborNormTotal,
	};
}

export function buildZtcProjectComparison(
	rows: ZtcDiaryRow[],
	rates: ZtcRateProject[],
) {
	const projects = new Map<string, ProjectGroup>();
	let unassignedAdditionalHours = 0;
	for (const row of rows) {
		if (isZtcQualityRow(row)) continue;
		const payroll = getZtcPayrollValues(row);
		const additional =
			isZtcAdditionalWorkRow(row) || isZtcAdditionalDetailsRow(row);
		const name = String(row.Location ?? "").trim();
		if (!name || name.toLocaleLowerCase("lv") === "papilddarbi") {
			if (additional) unassignedAdditionalHours += Math.max(0, payroll.hours);
			continue;
		}
		const key = name.toLocaleLowerCase("lv");
		let project = projects.get(key);
		if (!project) {
			project = {
				name,
				rows: [],
				tasks: new Map(),
				additionalHours: 0,
				additionalPay: 0,
			};
			projects.set(key, project);
		}
		const summaryRow = { ...row, Location: project.name };
		project.rows.push(summaryRow);
		if (additional) {
			project.additionalHours += Math.max(0, payroll.hours);
			project.additionalPay += payroll.sum;
			continue;
		}
		const resolved = resolveZtcRateTaskForRow(row, rates);
		const taskName =
			resolved?.canonicalTask ||
			cleanZtcWorkName(row.Works) ||
			"Nenorādīts darbs";
		const unit = normalizeUnit(row.Units);
		const taskKey = JSON.stringify([getZtcTaskIdentityKey(taskName), unit]);
		let group = project.tasks.get(taskKey);
		if (!group) {
			group = {
				value: {
					...emptyZtcComparisonTotals(),
					key: taskKey,
					name: taskName,
					unit,
				},
				rows: [],
			};
			project.tasks.set(taskKey, group);
		}
		group.rows.push(summaryRow);
		const task = group.value;
		const hours = parseZtcPayrollNumber(row.TimeInvolved, Number.NaN);
		const quantity = parseZtcPayrollNumber(row.Amounts, Number.NaN);
		const rate = parseZtcPayrollNumber(row.Location_Custom_2, Number.NaN);
		const stored = readZtcLaborNormFromMetadata(row.Comments_Custom_2);
		const storedNorm =
			Number.isFinite(rate) &&
			(!stored.unit || normalizeUnit(stored.unit) === unit)
				? stored.plannedHoursPerUnit
				: null;
		const configuredNorm =
			resolved && normalizeUnit(resolved.entry.unit) === unit
				? parseZtcLaborNormNumber(resolved.entry.laborNorm)
				: null;
		const norm = storedNorm ?? configuredNorm;
		task.records++;
		task.hours += Number.isFinite(hours) ? Math.max(0, hours) : 0;
		task.pay += payroll.sum;
		if (!Number.isFinite(rate)) task.unpricedRecords++;
		if (Number.isFinite(quantity) && quantity > 0) {
			task.quantity += quantity;
			task.quantityRecords++;
		}
		if (
			Number.isFinite(hours) &&
			hours >= 0 &&
			quantity > 0 &&
			norm != null &&
			unit !== "?"
		) {
			task.comparedHours += hours;
			task.plannedHours += quantity * norm;
			task.comparedRecords++;
		}
	}
	return {
		projects: [...projects.entries()]
			.map(
				([key, project]): ZtcComparisonProject => ({
					key,
					name: project.name,
					additionalHours: project.additionalHours,
					additionalPay: project.additionalPay,
					summary: scopeSummary(project.rows, rates, project.name),
					tasks: [...project.tasks.values()].map((group) => ({
						...group.value,
						summary: scopeSummary(group.rows, rates, project.name),
					})),
				}),
			)
			.sort((a, b) => a.name.localeCompare(b.name, "lv")),
		unassignedAdditionalHours,
	};
}
