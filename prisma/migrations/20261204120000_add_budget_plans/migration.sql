-- Planned marketing budget for the Budget Dashboard.
--
-- One line per month x business unit x channel. `planned` is the budget;
-- `actual` is a manually entered spend used only for channels we can't pull
-- automatically (the ad channels Meta / Google / OpenAI get their actuals from
-- ads_performance). Unit and channel are app-level keys.

-- CreateTable
CREATE TABLE "marketing_budget_plans" (
    "id" TEXT NOT NULL,
    "period" DATE NOT NULL,
    "unit" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "planned" DECIMAL(18,2) NOT NULL,
    "actual" DECIMAL(18,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_budget_plans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketing_budget_plans_period_idx" ON "marketing_budget_plans"("period");

-- CreateIndex
CREATE UNIQUE INDEX "marketing_budget_plans_period_unit_channel_key" ON "marketing_budget_plans"("period", "unit", "channel");
