-- Assigned team on a Marketing OS project: the user ids picked at creation,
-- who get a new-project notification email. Owner stays the single
-- person-in-charge; this is the wider assigned team.

-- AlterTable
ALTER TABLE "marketing_projects" ADD COLUMN "assigneeIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
