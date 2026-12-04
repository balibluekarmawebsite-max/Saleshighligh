-- Approval Center queue: creative / budget / copy / vendor sign-offs. Anyone
-- with Marketing OS access can submit; only an ADMIN records the decision.

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'Creative',
    "submittedBy" TEXT NOT NULL,
    "unit" TEXT,
    "note" TEXT,
    "amount" DECIMAL(18,2),
    "link" TEXT,
    "dueDate" DATE,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "approval_requests_status_idx" ON "approval_requests"("status");
