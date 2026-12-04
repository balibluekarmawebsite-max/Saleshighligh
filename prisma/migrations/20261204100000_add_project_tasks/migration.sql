-- Marketing OS: project task checklist + auto-progress.
--
-- Adds a checklist of tasks per project (each assignable and tickable) and an
-- `autoProgress` flag on the project so its progress can mirror task completion.

-- AlterTable
ALTER TABLE "marketing_projects" ADD COLUMN "autoProgress" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "project_tasks" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "assignee" TEXT,
    "due" DATE,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "project_tasks_projectId_idx" ON "project_tasks"("projectId");

-- AddForeignKey
ALTER TABLE "project_tasks" ADD CONSTRAINT "project_tasks_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "marketing_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
