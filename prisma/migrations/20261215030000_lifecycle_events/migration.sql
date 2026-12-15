-- Asset & loan lifecycle events: disposal, improvement, revaluation/impairment
-- for assets; prepayment, early payoff, rate change, write-off for loans.

-- AlterEnum: new journal source types
ALTER TYPE "JournalSourceType" ADD VALUE 'ASSET_DISPOSAL';
ALTER TYPE "JournalSourceType" ADD VALUE 'ASSET_IMPROVEMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'ASSET_REVALUATION';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_PREPAYMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_PAYOFF';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_WRITE_OFF';

-- AlterEnum: loan can be written off
ALTER TYPE "LoanStatus" ADD VALUE 'WRITTEN_OFF';

-- CreateEnum
CREATE TYPE "AssetEventType" AS ENUM ('DISPOSAL', 'IMPROVEMENT', 'REVALUATION');
CREATE TYPE "LoanEventType" AS ENUM ('PREPAYMENT', 'PAYOFF', 'RATE_CHANGE', 'WRITE_OFF');

-- AlterTable
ALTER TABLE "FixedAsset" ADD COLUMN "disposedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AssetEvent" (
    "id" TEXT NOT NULL,
    "fixedAssetId" TEXT NOT NULL,
    "type" "AssetEventType" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "resultAmount" DECIMAL(18,2),
    "note" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssetEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LoanEvent" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "type" "LoanEventType" NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "newRate" DECIMAL(9,6),
    "note" TEXT,
    "journalEntryId" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoanEvent_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "AssetEvent_journalEntryId_key" ON "AssetEvent"("journalEntryId");
CREATE INDEX "AssetEvent_fixedAssetId_idx" ON "AssetEvent"("fixedAssetId");
CREATE INDEX "AssetEvent_type_idx" ON "AssetEvent"("type");
CREATE UNIQUE INDEX "LoanEvent_journalEntryId_key" ON "LoanEvent"("journalEntryId");
CREATE INDEX "LoanEvent_loanId_idx" ON "LoanEvent"("loanId");
CREATE INDEX "LoanEvent_type_idx" ON "LoanEvent"("type");

-- Foreign keys
ALTER TABLE "AssetEvent" ADD CONSTRAINT "AssetEvent_fixedAssetId_fkey" FOREIGN KEY ("fixedAssetId") REFERENCES "FixedAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssetEvent" ADD CONSTRAINT "AssetEvent_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LoanEvent" ADD CONSTRAINT "LoanEvent_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoanEvent" ADD CONSTRAINT "LoanEvent_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Lifecycle accounts (idempotent)
INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance", "isActive", "createdAt") VALUES
  ('seed_acct_loss_disposal', '6100', 'Kerugian Pelepasan Aset Tetap (Loss on Disposal)', 'EXPENSE', 'DEBIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_impairment', '6110', 'Kerugian Penurunan Nilai Aset (Impairment Loss)', 'EXPENSE', 'DEBIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_gain_disposal', '4910', 'Keuntungan Pelepasan Aset Tetap (Gain on Disposal)', 'INCOME', 'CREDIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_other_income', '4920', 'Pendapatan Lain-Lain (Other Income)', 'INCOME', 'CREDIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_reval_surplus', '3200', 'Surplus Revaluasi Aset Tetap (Revaluation Surplus)', 'EQUITY', 'CREDIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_paid_in_capital', '3300', 'Tambahan Modal Disetor (Additional Paid-in Capital)', 'EQUITY', 'CREDIT', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Set expenseCategory for the two expense accounts (column exists on Account)
UPDATE "Account" SET "expenseCategory" = 'OTHER' WHERE "code" IN ('6100', '6110') AND "expenseCategory" IS NULL;
