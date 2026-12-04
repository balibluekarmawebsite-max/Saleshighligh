-- Per-user Marketing OS sub-section access.
--
-- Adds `marketingOsSections` to the user: the list of Marketing OS sub-menus
-- (calendar, projects, deadlines, workload, budget, content, approvals, units,
-- assets) a user may open. Empty = all sections; ADMIN always sees all. Only
-- meaningful alongside `canAccessMarketingOs`.

-- AlterTable
ALTER TABLE "users" ADD COLUMN "marketingOsSections" TEXT[] DEFAULT ARRAY[]::TEXT[];
