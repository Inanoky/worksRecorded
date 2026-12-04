import {
	parseZtcLaborNormNumber,
	readZtcLaborNormFromMetadata,
} from "@/flows/ztc-production/lib/ztc-labor-norm";
import {
	emptyZtcComparisonTotals,
	type ZtcComparisonProject,
	type ZtcComparisonTask,
} from "@/flows/ztc-production/lib/ztc-project-comparison";
import {
	resolveZtcRateTaskForRow,
	type ZtcRateProject,
} from "@/flows/ztc-production/lib/ztc-rate-resolver";
import { normalizeZtcRateUnit } from "@/flows/ztc-production/lib/ztc-rate-units";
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

export function buildZtcProjectComparison(
	rows: ZtcDiaryRow[],
	rates: ZtcRateProject[],
) {
	const projects = new Map<string, ZtcComparisonProject>();
	const tasks = new Map<string, Map<string, ZtcComparisonTask>>();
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
			project = { key, name, tasks: [], additionalHours: 0, additionalPay: 0 };
			projects.set(key, project);
			tasks.set(key, new Map());
		}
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
		const projectTasks = tasks.get(key) ?? new Map<string, ZtcComparisonTask>();
		tasks.set(key, projectTasks);
		let task = projectTasks.get(taskKey);
		if (!task) {
			task = {
				...emptyZtcComparisonTotals(),
				key: taskKey,
				name: taskName,
				unit,
			};
			projectTasks.set(taskKey, task);
			project.tasks.push(task);
		}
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
		projects: [...projects.values()].sort((a, b) =>
			a.name.localeCompare(b.name, "lv"),
		),
		unassignedAdditionalHours,
	};
}
