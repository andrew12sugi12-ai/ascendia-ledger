-- Volume rebates: a quarterly rebate owed to a customer, released once the
-- quarter's invoices are paid, then applied as a credit on the next order
-- (Dr Retur & Potongan Penjualan / Cr Piutang Dagang). Adds the RebateStatus
-- enum, a REBATE journal source type, and the CustomerRebate table.

-- CreateEnum
CREATE TYPE "RebateStatus" AS ENUM ('PENDING', 'RELEASABLE', 'APPLIED', 'FORFEITED');

-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'REBATE';

-- CreateTable
CREATE TABLE "CustomerRebate" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "quarter" INTEGER NOT NULL,
    "basisAmount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "ratePct" DECIMAL(7,4),
    "amount" DECIMAL(18,2) NOT NULL,
    "status" "RebateStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "appliedAt" TIMESTAMP(3),
    "journalEntryId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CustomerRebate_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "CustomerRebate_customerId_year_quarter_key" ON "CustomerRebate"("customerId", "year", "quarter");
CREATE INDEX "CustomerRebate_customerId_idx" ON "CustomerRebate"("customerId");
CREATE INDEX "CustomerRebate_status_idx" ON "CustomerRebate"("status");

-- Foreign keys
ALTER TABLE "CustomerRebate" ADD CONSTRAINT "CustomerRebate_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
