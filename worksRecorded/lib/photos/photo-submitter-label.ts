import type { OrganizationLanguage } from "@/lib/dashboard-i18n";

export function photoSubmitterLabel(
	submittedBy: string | null | undefined,
	language: OrganizationLanguage,
) {
	if (submittedBy === null)
		return language === "lv" ? "Iesniedzējs nav zināms" : "Unknown submitter";
	return submittedBy;
}
