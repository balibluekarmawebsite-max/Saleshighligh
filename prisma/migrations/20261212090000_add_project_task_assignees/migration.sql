-- A timeline phase (project task) can have more than one person in charge.
-- `assignee` (single) is kept for backward compatibility and mirrors assignees[0].
ALTER TABLE "project_tasks" ADD COLUMN "assignees" TEXT[] DEFAULT ARRAY[]::TEXT[];
