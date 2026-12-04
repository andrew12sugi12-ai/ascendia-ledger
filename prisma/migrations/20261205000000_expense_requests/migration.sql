-- CreateEnum
CREATE TYPE "ExpenseRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'NEEDS_PROOF');

-- CreateTable
CREATE TABLE "ExpenseRequest" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "approvedAmount" DECIMAL(18,2),
    "category" TEXT NOT NULL,
    "status" "ExpenseRequestStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "proofPath" TEXT,
    "proofName" TEXT,
    "proofType" TEXT,
    "journalEntryId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExpenseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExpenseRequest_journalEntryId_key" ON "ExpenseRequest"("journalEntryId");

-- CreateIndex
CREATE INDEX "ExpenseRequest_status_createdAt_idx" ON "ExpenseRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "ExpenseRequest_createdById_idx" ON "ExpenseRequest"("createdById");
