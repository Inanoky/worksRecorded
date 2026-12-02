import type { BisDiaryLink } from "@/lib/bis/diary-send-options";
import { isProductionDemoBisScope } from "../bis-settings";

type SavedBisLink = Omit<BisDiaryLink, "id">;
type DemoDiaryRow = {
	BISId?: string | null;
	bisStatus?: string | null;
	demoBisLinked?: boolean;
	demoBisScope?: string | null;
	demoBisLinks?: Record<string, SavedBisLink>;
};

export function readDemoBisLink(row: DemoDiaryRow, scope: string | null) {
	if (!scope) return null;
	const saved = row.demoBisLinks?.[scope];
	if (saved) return saved;
	if (
		row.demoBisLinked &&
		row.BISId &&
		(row.demoBisScope === scope ||
			(row.demoBisScope == null && !isProductionDemoBisScope(scope)))
	)
		return { BISId: row.BISId, bisStatus: row.bisStatus ?? null };
	return null;
}
