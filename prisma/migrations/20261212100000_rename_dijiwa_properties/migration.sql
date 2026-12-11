-- Business rename: drop "Dijiwa" from the Seminyak and Ubud property names.
-- Several report surfaces (PDF/print, AI narrative context, daily and weekly
-- reports) read the property name from the database, so the stored rows are
-- updated here to match lib/constants.ts and the seed. Idempotent; BKV unchanged.
UPDATE "properties" SET "name" = 'Blue Karma Seminyak', "updatedAt" = now() WHERE "code" = 'BKDS';
UPDATE "properties" SET "name" = 'Blue Karma Ubud', "updatedAt" = now() WHERE "code" = 'BKDU';
