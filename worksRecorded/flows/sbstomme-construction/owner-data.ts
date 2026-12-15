import "server-only";
import { prisma } from "@/lib/utils/db";
import { summarizeProjectProgress } from "./diary-analysis";
import { buildSbStommeDiary } from "./diary-data";
import { diaryRecordVisibility, diaryReviewFields } from "./diary-record";
import { readSbStommeOwnerAccess } from "./owner-access";
import { isSbStommePilotOrganization } from "./scope";

export type SbStommeOwnerProject = ReturnType<
  typeof summarizeProjectProgress
> & {
  id: string;
  name: string;
};

export async function getSbStommeOwnerProjects(
  userId: string,
  organizationId: string | null,
): Promise<SbStommeOwnerProject[] | null> {
  if (!isSbStommePilotOrganization(organizationId)) return null;

  return prisma.$transaction(
    async (tx) => {
      const access = await readSbStommeOwnerAccess(tx, userId, organizationId);
      if (!access) return null;

      const projects = await tx.site.findMany({
        where: { organizationId: access.organizationId },
        select: {
          id: true,
          name: true,
          siteDiaryRecordsMap: true,
          analytics: { select: { currentWeekProgress: true } },
          sitediaryrecords: {
            where: {
              ...diaryRecordVisibility(access.organizationId),
              Works: { not: null },
            },
            select: { ...diaryReviewFields, diaryNumber: true },
          },
        },
      });

      return projects
        .map((project) => ({
          id: project.id,
          name: project.name,
          ...summarizeProjectProgress(
            buildSbStommeDiary({
              projectName: project.name,
              siteDiaryRecordsMap: project.siteDiaryRecordsMap,
              analytics: project.analytics?.currentWeekProgress,
              records: project.sitediaryrecords,
            }),
          ),
        }))
        .sort(
          (a, b) =>
            (b.latestEntryDate ?? "").localeCompare(a.latestEntryDate ?? "") ||
            a.name.localeCompare(b.name, "lv") ||
            a.id.localeCompare(b.id),
        );
    },
    { isolationLevel: "RepeatableRead" },
  );
}
