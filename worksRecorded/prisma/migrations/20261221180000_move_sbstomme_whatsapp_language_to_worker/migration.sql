ALTER TABLE "workers"
ADD COLUMN "whatsappLanguage" TEXT NOT NULL DEFAULT 'lv';

WITH worker_preference AS (
  SELECT DISTINCT ON (member."workerId")
    member."workerId", member."whatsappLanguage"
  FROM "SbStommeProjectMember" AS member
  JOIN "workers" AS worker ON worker.id = member."workerId"
  JOIN "Site" AS site ON site.id = member."siteId"
  WHERE member.role = 'worker'
    AND member."userId" IS NULL
    AND site."organizationId" = worker."organizationId"
    AND member."whatsappLanguage" IN ('lv', 'en', 'ru')
  ORDER BY member."workerId",
    (member."whatsappLanguage" <> 'lv') DESC,
    (member."approvedAt" IS NOT NULL AND member."approvedByUserId" IS NOT NULL) DESC,
    member."approvedAt" DESC NULLS LAST,
    member."siteId",
    member.id
)
UPDATE "workers" AS worker
SET "whatsappLanguage" = preference."whatsappLanguage"
FROM worker_preference AS preference
WHERE worker.id = preference."workerId";
