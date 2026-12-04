-- Marketing OS: the Project Database (board / table project tracker).
--
-- A group-wide list of marketing projects with owner, unit, priority, a
-- free-text pipeline stage, a health status, progress and a due date. Not tied
-- to a property or report period.

-- CreateEnum
CREATE TYPE "MarketingProjectPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "MarketingProjectStatus" AS ENUM ('ON_TRACK', 'AT_RISK', 'BLOCKED', 'DONE');

-- CreateTable
CREATE TABLE "marketing_projects" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "owner" TEXT,
    "priority" "MarketingProjectPriority" NOT NULL DEFAULT 'MEDIUM',
    "stage" TEXT NOT NULL DEFAULT 'Brief',
    "status" "MarketingProjectStatus" NOT NULL DEFAULT 'ON_TRACK',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "due" DATE,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "marketing_projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketing_projects_status_idx" ON "marketing_projects"("status");
