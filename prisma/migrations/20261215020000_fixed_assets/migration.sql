-- Fixed Assets (aktiva tetap) + depreciation schedule. Depreciation posts
-- Dr depreciation expense / Cr accumulated depreciation when recorded.

-- CreateEnum
CREATE TYPE "DepreciationMethod" AS ENUM ('STRAIGHT_LINE', 'DECLINING_BALANCE');
CREATE TYPE "FixedAssetStatus" AS ENUM ('ACTIVE', 'FULLY_DEPRECIATED', 'DISPOSED');
CREATE TYPE "DepreciationEntryStatus" AS ENUM ('PENDING', 'POSTED');

-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'ASSET_ACQUISITION';
ALTER TYPE "JournalSourceType" ADD VALUE 'DEPRECIATION';

-- CreateTable
CREATE TABLE "FixedAsset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "reference" TEXT,
    "acquisitionDate" TIMESTAMP(3) NOT NULL,
    "acquisitionCost" DECIMAL(18,2) NOT NULL,
    "salvageValue" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "usefulLifeMonths" INTEGER NOT NULL,
    "method" "DepreciationMethod" NOT NULL DEFAULT 'STRAIGHT_LINE',
    "assetAccountId" TEXT NOT NULL,
    "accumulatedAccountId" TEXT NOT NULL,
    "expenseAccountId" TEXT NOT NULL,
    "acquisitionJournalEntryId" TEXT,
    "status" "FixedAssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FixedAsset_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DepreciationEntry" (
    "id" TEXT NOT NULL,
    "fixedAssetId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "periodDate" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "bookValueAfter" DECIMAL(18,2) NOT NULL,
    "status" "DepreciationEntryStatus" NOT NULL DEFAULT 'PENDING',
    "postedAt" TIMESTAMP(3),
    "journalEntryId" TEXT,
    CONSTRAINT "DepreciationEntry_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "FixedAsset_acquisitionJournalEntryId_key" ON "FixedAsset"("acquisitionJournalEntryId");
CREATE INDEX "FixedAsset_status_idx" ON "FixedAsset"("status");
CREATE UNIQUE INDEX "DepreciationEntry_journalEntryId_key" ON "DepreciationEntry"("journalEntryId");
CREATE UNIQUE INDEX "DepreciationEntry_fixedAssetId_sequence_key" ON "DepreciationEntry"("fixedAssetId", "sequence");
CREATE INDEX "DepreciationEntry_fixedAssetId_idx" ON "DepreciationEntry"("fixedAssetId");
CREATE INDEX "DepreciationEntry_periodDate_idx" ON "DepreciationEntry"("periodDate");
CREATE INDEX "DepreciationEntry_status_idx" ON "DepreciationEntry"("status");

-- Foreign keys
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_assetAccountId_fkey" FOREIGN KEY ("assetAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_accumulatedAccountId_fkey" FOREIGN KEY ("accumulatedAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_expenseAccountId_fkey" FOREIGN KEY ("expenseAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FixedAsset" ADD CONSTRAINT "FixedAsset_acquisitionJournalEntryId_fkey" FOREIGN KEY ("acquisitionJournalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DepreciationEntry" ADD CONSTRAINT "DepreciationEntry_fixedAssetId_fkey" FOREIGN KEY ("fixedAssetId") REFERENCES "FixedAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DepreciationEntry" ADD CONSTRAINT "DepreciationEntry_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Depreciation expense account (idempotent). 1500/1510 already seeded.
INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance", "expenseCategory", "isActive", "createdAt")
VALUES ('seed_acct_depreciation', '6090', 'Biaya Penyusutan (Depreciation Expense)', 'EXPENSE', 'DEBIT', 'OPERATIONAL', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
