-- CreateTable
CREATE TABLE "weekly_actuals" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "rnSold" INTEGER,
    "occActual" DECIMAL(7,4),
    "arrActual" DECIMAL(14,2),
    "revActual" DECIMAL(16,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "weekly_actuals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "weekly_actuals_propertyId_year_month_key" ON "weekly_actuals"("propertyId", "year", "month");

-- AddForeignKey
ALTER TABLE "weekly_actuals" ADD CONSTRAINT "weekly_actuals_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Data backfill (idempotent): populate the fixed WeeklyActual table from the
-- legacy per-week Actual columns (weekly_monthly_stats.occActual / arrActual /
-- revActual / rnSold) that earlier weekly reports carried. Running this inside
-- the migration means it happens automatically at deploy, so the Section B grid
-- keeps showing the actuals that were already entered — now on EVERY week of the
-- year instead of only the one week each pull happened to target.
--
-- For each (property, year, month) it takes the most recent week's Actual values
-- (by report end date). Occupancy is a 0–1 fraction in BOTH tables, so it is
-- copied as-is (no ×100). NULLs are preserved (the columns are nullable) so a
-- month with no data stays blank rather than reading as 0. ON CONFLICT DO
-- NOTHING so it never clobbers a value already set on the new annual table and
-- is safe to re-run.
INSERT INTO "weekly_actuals" ("id", "propertyId", "year", "month", "rnSold", "occActual", "arrActual", "revActual", "createdAt", "updatedAt")
SELECT
  md5(random()::text || s."propertyId" || s."year"::text || s."month"::text),
  s."propertyId",
  s."year",
  s."month",
  s."rnSold",
  s."occActual",
  s."arrActual",
  s."revActual",
  NOW(),
  NOW()
FROM (
  SELECT DISTINCT ON (r."propertyId", r."year", m."month")
    r."propertyId", r."year", m."month", m."rnSold", m."occActual", m."arrActual", m."revActual"
  FROM "weekly_monthly_stats" m
  JOIN "weekly_reports" r ON r."id" = m."reportWeekId"
  WHERE m."rnSold" IS NOT NULL OR m."occActual" IS NOT NULL OR m."arrActual" IS NOT NULL OR m."revActual" IS NOT NULL
  ORDER BY r."propertyId", r."year", m."month", r."endDate" DESC
) s
ON CONFLICT ("propertyId", "year", "month") DO NOTHING;
