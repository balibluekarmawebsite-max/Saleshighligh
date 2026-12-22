-- A marketing calendar event can span a date range (a multi-day event or a
-- campaign period), not just a single day. Add an optional end day; null means
-- a single-day event (the existing behaviour, so no backfill is needed).
ALTER TABLE "marketing_events" ADD COLUMN "endDate" DATE;
