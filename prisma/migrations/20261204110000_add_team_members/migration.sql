-- Marketing team roster + capacity for the Team Workload view.
--
-- People are auto-discovered from project owners / task assignees; a row here
-- lets you set a person's role, their weekly capacity (in weighted load points
-- — a High task is 3, Medium 2, Low 1) and hide anyone no longer on the team.
-- Keyed by the exact name used as owner / assignee elsewhere.

-- CreateTable
CREATE TABLE "team_members" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT,
    "capacity" INTEGER NOT NULL DEFAULT 12,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "team_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_members_name_key" ON "team_members"("name");
