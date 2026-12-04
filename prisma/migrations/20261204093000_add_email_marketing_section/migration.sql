-- Publication section: merge Magazine + Media/PR and add Email Marketing.
--
-- Adds the EMAIL_MARKETING narrative section used by the Action Plans page's
-- new "Publication" block (Email Marketing / Magazine / Public Relations).
-- This only *adds* an enum value and does not use it in the same statement, so
-- it runs fine in any SQL client. Existing MAGAZINE and PR content is untouched.

-- AlterEnum
ALTER TYPE "NarrativeSection" ADD VALUE IF NOT EXISTS 'EMAIL_MARKETING' BEFORE 'MAGAZINE';
