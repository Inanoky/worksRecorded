import type { ProjectSettingsData } from "@/app/dashboard/sites/[siteId]/settings/load-settings";
import type { getSbStommeTeam } from "@/server/actions/sbstomme-access";
import type { getSbStommeDiary } from "@/server/actions/sbstomme-diary";
import type {
	getConfig,
	getConstructionDiaryFilterOptions,
	getSiteDiaryMediaOnlyDays,
	getSiteDiaryRecordsPage,
} from "@/server/actions/site-diary-actions";
import type { ReportPerson } from "./internal-report-query";
import type { SbStommeOwnerProject } from "./owner-data";
import type { SbStommeForma2Payload } from "./SbStommeProjectCache";
import type { InventoryData } from "./tool-inventory/model";

export type JournalPage = Awaited<ReturnType<typeof getSiteDiaryRecordsPage>>;
export type Sections = {
	journal: JournalPage;
	config: Awaited<ReturnType<typeof getConfig>>;
	media: Awaited<ReturnType<typeof getSiteDiaryMediaOnlyDays>>;
	filters: Awaited<ReturnType<typeof getConstructionDiaryFilterOptions>>;
	settings: ProjectSettingsData;
	owner: SbStommeOwnerProject[];
	people: ReportPerson[];
	review: Awaited<ReturnType<typeof getSbStommeDiary>>;
	forma2: SbStommeForma2Payload;
	tools: InventoryData;
	team: Awaited<ReturnType<typeof getSbStommeTeam>>;
};
export type Section = keyof Sections;
export const firstPage = JSON.stringify({
	workFilters: [],
	floorFilters: [],
	sbStommeWorkerFilters: [],
	keyword: "",
	page: 1,
});
export type JournalDelta = Omit<JournalPage, "rows"> & {
	order: string[];
	changed: JournalPage["rows"];
};

export function applyJournalDelta(
	previous: JournalPage | undefined,
	delta: JournalDelta,
): JournalPage {
	const { order, changed, ...page } = delta;
	const rows = new Map(previous?.rows.map((row) => [row.id, row]));
	for (const row of changed) rows.set(row.id, row);
	return {
		...page,
		rows: order.map((id) => {
			const row = rows.get(id);
			if (!row) throw new Error("Nepilnīgi žurnāla dati.");
			return row;
		}),
	};
}
