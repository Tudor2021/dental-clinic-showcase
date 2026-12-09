-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "search_name" VARCHAR(210) NOT NULL DEFAULT '';

-- CreateIndex
CREATE INDEX "patients_search_name_idx" ON "patients"("search_name");


-- Backfill existing rows (Romanian diacritics, incl. cedilla variants)
UPDATE "patients" SET "search_name" = lower(translate(
  "lastName" || ' ' || "firstName",
  'ĂăÂâÎîȘșŞşȚțŢţÉéÈèÖöÜü',
  'AaAaIiSsSsTtTtEeEeOoUu'
));
