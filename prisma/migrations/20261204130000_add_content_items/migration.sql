-- Content Pipeline items (one card per post): idea -> in progress -> review ->
-- scheduled -> published. Platform / stage / format are app-level string keys.

-- CreateTable
CREATE TABLE "content_items" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "platform" TEXT NOT NULL DEFAULT 'Instagram',
    "unit" TEXT,
    "owner" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'IDEA',
    "format" TEXT,
    "publishDate" DATE,
    "caption" TEXT,
    "link" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "content_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_items_stage_idx" ON "content_items"("stage");
