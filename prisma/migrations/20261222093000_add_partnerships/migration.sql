-- Partnerships: a new Marketing Project Board module tracking Blue Karma's
-- external partnerships (influencer, media/PR, brand, vendor, venue, travel
-- trade, community). Validity dates drive renewal alerts; the signed agreement
-- and supporting files live in partnership_attachments.

-- CreateEnum
CREATE TYPE "PartnershipType" AS ENUM ('INFLUENCER', 'MEDIA_PR', 'BRAND', 'VENDOR', 'VENUE_EVENT', 'TRAVEL_TRADE', 'COMMUNITY', 'OTHER');

-- CreateEnum
CREATE TYPE "PartnershipStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ON_HOLD', 'ENDED');

-- CreateTable
CREATE TABLE "partnerships" (
    "id" TEXT NOT NULL,
    "partnerName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" "PartnershipType" NOT NULL DEFAULT 'OTHER',
    "status" "PartnershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "units" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "assigneeIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "contactName" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "link" TEXT,
    "description" TEXT,
    "validFrom" DATE,
    "validUntil" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partnerships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partnership_attachments" (
    "id" TEXT NOT NULL,
    "partnershipId" TEXT NOT NULL,
    "isAgreement" BOOLEAN NOT NULL DEFAULT false,
    "kind" "ProjectAttachmentKind" NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT,
    "storageKey" TEXT,
    "uploadedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partnership_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partnerships_status_idx" ON "partnerships"("status");

-- CreateIndex
CREATE INDEX "partnership_attachments_partnershipId_idx" ON "partnership_attachments"("partnershipId");

-- AddForeignKey
ALTER TABLE "partnership_attachments" ADD CONSTRAINT "partnership_attachments_partnershipId_fkey" FOREIGN KEY ("partnershipId") REFERENCES "partnerships"("id") ON DELETE CASCADE ON UPDATE CASCADE;
