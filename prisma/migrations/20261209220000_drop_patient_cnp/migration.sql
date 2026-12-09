-- The clinic keeps no national ID (CNP), birth date or sex: the odontogram
-- mode (adult / child) is chosen by the doctor. Dropping "cnp" also removes
-- its unique index.
DROP INDEX IF EXISTS "patients_cnp_key";
ALTER TABLE "patients" DROP COLUMN IF EXISTS "cnp";
ALTER TABLE "patients" DROP COLUMN IF EXISTS "birth_date";
ALTER TABLE "patients" DROP COLUMN IF EXISTS "sex";
