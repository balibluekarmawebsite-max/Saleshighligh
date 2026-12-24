-- CreateTable
-- Monthly PMS actuals for the Marketing Analytics recap. Independent of the
-- weekly report's Section B (weekly_actuals) so any year (2024, 2025, …) can be
-- backfilled via POST /api/analytics/actuals. Occupancy is a 0–1 fraction; every
-- value column is nullable so "no data" stays blank. No data backfill here: the
-- read layer falls back to weekly_actuals when a (property, year) has no monthly
-- row, so the current year keeps working until it is pulled into this table.
CREATE TABLE "monthly_actuals" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "rnSold" INTEGER,
    "occupancy" DECIMAL(7,4),
    "adr" DECIMAL(14,2),
    "revpar" DECIMAL(14,2),
    "revenue" DECIMAL(16,2),
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_actuals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "monthly_actuals_propertyId_year_month_key" ON "monthly_actuals"("propertyId", "year", "month");

-- AddForeignKey
ALTER TABLE "monthly_actuals" ADD CONSTRAINT "monthly_actuals_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties"("id") ON DELETE CASCADE ON UPDATE CASCADE;
