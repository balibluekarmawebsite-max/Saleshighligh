-- Marketing OS: the Marketing Calendar's persisted events.
--
-- A group-wide timeline of content, campaigns, events, influencer visits,
-- holidays and deadlines. Entered by hand, by clicking a day, or bulk-imported
-- with AI. Not tied to a property or report period.

-- CreateEnum
CREATE TYPE "MarketingEventType" AS ENUM ('CONTENT', 'CAMPAIGN', 'EVENT', 'INFLUENCER', 'HOLIDAY', 'DEADLINE');

-- CreateTable
CREATE TABLE "marketing_events" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "type" "MarketingEventType" NOT NULL DEFAULT 'EVENT',
    "title" TEXT NOT NULL,
    "unit" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketing_events_date_idx" ON "marketing_events"("date");
