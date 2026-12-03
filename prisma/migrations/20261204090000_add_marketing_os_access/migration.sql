-- Marketing OS module: per-user access grant (ADMIN always has access).
ALTER TABLE "users" ADD COLUMN "canAccessMarketingOs" BOOLEAN NOT NULL DEFAULT false;
