-- Project lifecycle (archive + recycle bin) and a per-user delete permission.

-- AlterTable: soft-delete / archive lifecycle on projects
ALTER TABLE "marketing_projects" ADD COLUMN "archivedAt" TIMESTAMP(3);
ALTER TABLE "marketing_projects" ADD COLUMN "archivedBy" TEXT;
ALTER TABLE "marketing_projects" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "marketing_projects" ADD COLUMN "deletedBy" TEXT;

-- CreateIndex
CREATE INDEX "marketing_projects_deletedAt_idx" ON "marketing_projects"("deletedAt");
CREATE INDEX "marketing_projects_archivedAt_idx" ON "marketing_projects"("archivedAt");

-- AlterTable: per-user permission to delete projects
ALTER TABLE "users" ADD COLUMN "canDeleteProjects" BOOLEAN NOT NULL DEFAULT false;
