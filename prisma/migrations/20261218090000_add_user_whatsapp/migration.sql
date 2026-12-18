-- WhatsApp number (E.164, e.g. +6281234567890) for Marketing OS new-project
-- notifications. Null = this user is not notified by WhatsApp. Numbers are
-- filled in under Admin → Users; sending stays off until the Twilio env vars
-- are set (see .env.example / DEPLOY.md).

-- AlterTable
ALTER TABLE "users" ADD COLUMN "whatsapp" TEXT;
