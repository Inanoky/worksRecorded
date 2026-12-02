import type {
	BisCaseOption,
	BisConstructionRoundOption,
} from "@/server/actions/BIS/service";

export const DEMO_SETTINGS_PATH = "/demo#settings";
export const DEMO_BIS_TEST_ORIGIN = "https://test.bis.gov.lv";
export const DEMO_BIS_PRODUCTION_ORIGIN = "https://bis.gov.lv";

export function isProductionDemoBisScope(scope: string | null) {
	return scope?.startsWith("production:") ?? false;
}

export type DemoCopiedWork = {
	id: string;
	date: string;
	work: string;
	location: string | null;
	quantity: number | null;
	unit: string | null;
	description: string | null;
	bisId: string;
	bisStatus: string;
	workers: number | null;
	hours: number | null;
};

export type DemoBisSettings = {
	access: "signed-out" | "forbidden" | "admin";
	environment: "production" | "test";
	canAuthorize: boolean;
	connected: boolean;
	selectedCase: BisCaseOption | null;
	selectedRound: BisConstructionRoundOption | null;
	cases: BisCaseOption[];
	rounds: BisConstructionRoundOption[];
	message?: string;
};
