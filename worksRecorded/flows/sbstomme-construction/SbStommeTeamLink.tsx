import { UsersRound } from "lucide-react";
import { FimaProjectNavigationLink } from "@/components/fima/FimaProjectNavigationLink";
import { normalizeOrganizationLanguage } from "@/lib/dashboard-i18n";

export function SbStommeTeamLink({
  siteId,
  organizationLanguage,
}: {
  siteId: string;
  organizationLanguage?: string | null;
}) {
  return (
    <FimaProjectNavigationLink
      href={`/dashboard/sites/${siteId}/settings?section=team`}
      className="inline-flex items-center gap-1.5 text-sm font-medium underline underline-offset-4"
    >
      <UsersRound className="size-4" aria-hidden="true" />
      {normalizeOrganizationLanguage(organizationLanguage) === "lv"
        ? "Komanda"
        : "Team"}
    </FimaProjectNavigationLink>
  );
}
