-- Marketing Analytics module: RAW per-reservation arrival facts from the VHP
-- "Arrival Guest" report, kept multi-year and cross-property so demand /
-- occupancy / channel / booking-window analytics can slice them on any axis.
-- Deduplicated on (propertyCode, reservationNumber). Only raw inputs are stored;
-- occupancy / ADR / RevPAR / lead time are derived in lib/analytics.

-- CreateTable
CREATE TABLE "arrivals" (
    "id" TEXT NOT NULL,
    "propertyCode" TEXT NOT NULL,
    "reservationNumber" TEXT NOT NULL,
    "arrivalDate" DATE NOT NULL,
    "departureDate" DATE,
    "nights" INTEGER NOT NULL,
    "physicalRooms" INTEGER NOT NULL DEFAULT 1,
    "nightlyRate" DECIMAL(18,2) NOT NULL,
    "guests" INTEGER,
    "roomCode" TEXT NOT NULL,
    "roomCodeMapped" BOOLEAN NOT NULL DEFAULT true,
    "countryCode" TEXT,
    "countryName" TEXT NOT NULL,
    "agentName" TEXT,
    "channel" TEXT NOT NULL,
    "channelDetail" TEXT,
    "reservationStatus" TEXT,
    "bookingDate" DATE,
    "leadTimeDays" INTEGER,
    "sourceSheet" TEXT,
    "importId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "arrivals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "arrival_imports" (
    "id" TEXT NOT NULL,
    "source" TEXT,
    "fileName" TEXT,
    "rowsSeen" INTEGER NOT NULL DEFAULT 0,
    "rowsImported" INTEGER NOT NULL DEFAULT 0,
    "rowsSkipped" INTEGER NOT NULL DEFAULT 0,
    "rangeStart" DATE,
    "rangeEnd" DATE,
    "uploadedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "arrival_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "arrivals_propertyCode_reservationNumber_key" ON "arrivals"("propertyCode", "reservationNumber");

-- CreateIndex
CREATE INDEX "arrivals_propertyCode_arrivalDate_idx" ON "arrivals"("propertyCode", "arrivalDate");

-- CreateIndex
CREATE INDEX "arrivals_arrivalDate_idx" ON "arrivals"("arrivalDate");

-- CreateIndex
CREATE INDEX "arrivals_channel_idx" ON "arrivals"("channel");

-- CreateIndex
CREATE INDEX "arrivals_countryCode_idx" ON "arrivals"("countryCode");

-- AddForeignKey
ALTER TABLE "arrivals" ADD CONSTRAINT "arrivals_importId_fkey" FOREIGN KEY ("importId") REFERENCES "arrival_imports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "arrivals" ADD CONSTRAINT "arrivals_propertyCode_fkey" FOREIGN KEY ("propertyCode") REFERENCES "properties"("code") ON DELETE CASCADE ON UPDATE CASCADE;
