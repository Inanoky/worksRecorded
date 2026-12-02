import { useEffect, useMemo, useState } from "react";
import MaterialsTableClient from "@/app/dashboard/sites/[siteId]/BIS/Components/materials-table-client";
import { WarehouseInvoiceImport } from "@/flows/default-construction/frontend/WarehouseInvoiceImport";
import { queryClientWarehouseMaterials } from "@/lib/bis/warehouse-client-query";
import { getWarehousePageMessages } from "@/lib/dashboard-i18n";
import {
	DEMO_BIS_PRODUCTION_ORIGIN,
	isProductionDemoBisScope,
} from "../bis-settings";
import { DEMO_SITE_ID } from "../constants";
import type { DemoBisStatus } from "./bis";
import type { LocalData } from "./store";
import {
	loadWarehouseBisOptions,
	type WarehouseBisOptions,
	warehouseBisTableActions,
	warehousePositions,
	warehouseRows,
	warehouseSampleUrl,
	warehouseTableActions,
} from "./warehouse";

const noBisConfigurations: never[] = [];
const organizationLanguage = "lv";

export function OzoluWarehouse({
	data,
	connection,
}: {
	data: LocalData;
	connection: DemoBisStatus | null;
}) {
	const scope = isProductionDemoBisScope(connection?.scope ?? null)
		? connection?.scope
		: undefined;
	const [bisOptions, setBisOptions] = useState<{
		scope: string;
		options?: WarehouseBisOptions;
		error?: string;
	}>();
	useEffect(() => {
		if (!scope) return;
		const controller = new AbortController();
		void loadWarehouseBisOptions(scope, controller.signal).then(
			(options) => {
				if (!controller.signal.aborted) setBisOptions({ scope, options });
			},
			(error: unknown) => {
				if (!controller.signal.aborted)
					setBisOptions({
						scope,
						error:
							error instanceof Error
								? error.message
								: "Neizdevās ielādēt BIS materiālus.",
					});
			},
		);
		return () => controller.abort();
	}, [scope]);
	const bisActions = useMemo(
		() => (scope ? warehouseBisTableActions(scope) : null),
		[scope],
	);
	const state = bisOptions?.scope === scope ? bisOptions : undefined;
	const positions = useMemo(() => warehousePositions(data), [data]);
	const materials = useMemo(() => warehouseRows(data, scope), [data, scope]);
	const pagination = useMemo(
		() =>
			queryClientWarehouseMaterials(
				materials,
				{ pageSize: 50 },
				{ showSpendInsights: true, forma2Positions: positions },
			),
		[materials, positions],
	);
	const copy = getWarehousePageMessages(organizationLanguage);
	return (
		<div className="space-y-6 p-4 md:p-6">
			<div>
				<h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
				<p className="text-sm text-muted-foreground">{copy.description}</p>
			</div>
			<WarehouseInvoiceImport
				siteId={DEMO_SITE_ID}
				organizationLanguage={organizationLanguage}
				sampleInvoiceUrl={warehouseSampleUrl}
			/>
			{scope && state?.error ? (
				<p role="alert" className="text-sm text-destructive">
					{state.error}
				</p>
			) : null}
			<MaterialsTableClient
				key={scope ?? "local"}
				siteId={DEMO_SITE_ID}
				organizationLanguage={organizationLanguage}
				showSpendInsights
				bisEnabled={Boolean(scope)}
				bisBaseUrl={scope ? DEMO_BIS_PRODUCTION_ORIGIN : ""}
				bisSendOnly
				bisSendDestination={scope ? connection?.destination : undefined}
				materials={materials}
				isDefaultConstructionFlow
				forma2Enabled={positions.length > 0}
				forma2PositionOptions={positions}
				materialConfigurations={
					state?.options?.materialConfigurations ?? noBisConfigurations
				}
				materialMeasures={
					state?.options?.materialMeasures ?? noBisConfigurations
				}
				materialTypes={state?.options?.materialTypes ?? noBisConfigurations}
				transferTargets={noBisConfigurations}
				initialPagination={pagination}
				{...warehouseTableActions}
				{...bisActions}
			/>
		</div>
	);
}
