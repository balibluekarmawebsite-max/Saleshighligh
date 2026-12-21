-- A marketing project can serve several units (outlets), not just one. Add a
-- `units` array alongside the existing single `unit` (which is kept in sync as
-- the primary = units[0] for grouping and legacy readers).
ALTER TABLE "marketing_projects" ADD COLUMN "units" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Backfill: seed `units` from the existing single `unit` so current projects
-- keep their unit after the change. Idempotent (only fills rows still empty).
UPDATE "marketing_projects"
SET "units" = ARRAY["unit"]
WHERE "unit" IS NOT NULL
  AND "unit" <> ''
  AND ("units" IS NULL OR cardinality("units") = 0);
