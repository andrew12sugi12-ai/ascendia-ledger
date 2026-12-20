-- Perakitan (assembly): make-to-stock assembled bikes built from their BOM with
-- capitalized assembly labor (commission). Adds the assembled flag + commission
-- to Product, the AssemblyOrder/AssemblyOrderLine tables, a journal source type,
-- and the Utang Komisi Perakitan (2280) payable account.

-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'ASSEMBLY';

-- AlterTable: make-to-stock flag + per-unit assembly commission
ALTER TABLE "Product" ADD COLUMN "assembled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Product" ADD COLUMN "assemblyCommission" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "AssemblyOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "bikeId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "reworkCount" INTEGER NOT NULL DEFAULT 0,
    "commissionRate" DECIMAL(18,2) NOT NULL,
    "laborCost" DECIMAL(18,2) NOT NULL,
    "materialCost" DECIMAL(18,2) NOT NULL,
    "note" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssemblyOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AssemblyOrderLine" (
    "id" TEXT NOT NULL,
    "assemblyOrderId" TEXT NOT NULL,
    "componentId" TEXT NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "unitCost" DECIMAL(18,2) NOT NULL,
    CONSTRAINT "AssemblyOrderLine_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "AssemblyOrder_number_key" ON "AssemblyOrder"("number");
CREATE UNIQUE INDEX "AssemblyOrder_journalEntryId_key" ON "AssemblyOrder"("journalEntryId");
CREATE INDEX "AssemblyOrder_date_idx" ON "AssemblyOrder"("date");
CREATE INDEX "AssemblyOrderLine_assemblyOrderId_idx" ON "AssemblyOrderLine"("assemblyOrderId");
CREATE INDEX "AssemblyOrderLine_componentId_idx" ON "AssemblyOrderLine"("componentId");

-- Foreign keys
ALTER TABLE "AssemblyOrder" ADD CONSTRAINT "AssemblyOrder_bikeId_fkey" FOREIGN KEY ("bikeId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssemblyOrder" ADD CONSTRAINT "AssemblyOrder_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AssemblyOrder" ADD CONSTRAINT "AssemblyOrder_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AssemblyOrderLine" ADD CONSTRAINT "AssemblyOrderLine_assemblyOrderId_fkey" FOREIGN KEY ("assemblyOrderId") REFERENCES "AssemblyOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssemblyOrderLine" ADD CONSTRAINT "AssemblyOrderLine_componentId_fkey" FOREIGN KEY ("componentId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Assembly commission payable account (idempotent)
INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance", "isActive", "createdAt") VALUES
  ('seed_acct_komisi_perakitan', '2280', 'Utang Komisi Perakitan (Assembly Commission Payable)', 'LIABILITY', 'CREDIT', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
