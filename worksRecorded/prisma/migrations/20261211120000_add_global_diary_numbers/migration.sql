BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE "sitediaryrecords" ADD COLUMN "diaryNumber" INTEGER;
ALTER TABLE "sitediaryrecords" DISABLE TRIGGER "assign_fima_diary_number";

WITH numbered AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id)::INTEGER AS number
    FROM "sitediaryrecords"
)
UPDATE "sitediaryrecords" AS record
SET "diaryNumber" = numbered.number
FROM numbered
WHERE record.id = numbered.id;

ALTER TABLE "sitediaryrecords" ENABLE TRIGGER "assign_fima_diary_number";
ALTER TABLE "sitediaryrecords"
    ALTER COLUMN "diaryNumber" SET NOT NULL,
    ADD CONSTRAINT "sitediaryrecords_diaryNumber_positive" CHECK ("diaryNumber" > 0);

ALTER TABLE "sitediaryrecords"
    ALTER COLUMN "diaryNumber" ADD GENERATED ALWAYS AS IDENTITY (NO CYCLE);

SELECT setval(
    pg_get_serial_sequence('"sitediaryrecords"', 'diaryNumber'),
    COALESCE(MAX("diaryNumber"), 1),
    MAX("diaryNumber") IS NOT NULL
) FROM "sitediaryrecords";

CREATE UNIQUE INDEX "sitediaryrecords_diaryNumber_key" ON "sitediaryrecords"("diaryNumber");

CREATE FUNCTION prevent_site_diary_number_change() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'A diary record number cannot be changed' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER prevent_site_diary_number_change
BEFORE UPDATE OF "diaryNumber" ON "sitediaryrecords"
FOR EACH ROW
WHEN (OLD."diaryNumber" IS DISTINCT FROM NEW."diaryNumber")
EXECUTE FUNCTION prevent_site_diary_number_change();

COMMIT;
