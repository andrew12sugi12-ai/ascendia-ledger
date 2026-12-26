-- The customer's own order number on a sale, a minimum stock per product, a delivery
-- time per supplier, and the tables behind matching the bank statement. Only adds.

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "minStock" DECIMAL(18,3);

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "leadDays" INTEGER;

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "customerPo" TEXT;

-- CreateTable
CREATE TABLE "BankStatement" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankLine" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "balance" DECIMAL(18,2),
    "matchId" TEXT,

    CONSTRAINT "BankLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankMatch" (
    "id" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankMatchEntry" (
    "matchId" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,

    CONSTRAINT "BankMatchEntry_pkey" PRIMARY KEY ("matchId","journalEntryId")
);

-- CreateIndex
CREATE INDEX "BankStatement_accountId_idx" ON "BankStatement"("accountId");

-- CreateIndex
CREATE INDEX "BankLine_statementId_idx" ON "BankLine"("statementId");

-- CreateIndex
CREATE INDEX "BankLine_date_idx" ON "BankLine"("date");

-- CreateIndex
CREATE INDEX "BankLine_matchId_idx" ON "BankLine"("matchId");

-- CreateIndex
CREATE INDEX "BankMatchEntry_journalEntryId_idx" ON "BankMatchEntry"("journalEntryId");

-- AddForeignKey
ALTER TABLE "BankStatement" ADD CONSTRAINT "BankStatement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankLine" ADD CONSTRAINT "BankLine_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "BankStatement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankLine" ADD CONSTRAINT "BankLine_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "BankMatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankMatchEntry" ADD CONSTRAINT "BankMatchEntry_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "BankMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankMatchEntry" ADD CONSTRAINT "BankMatchEntry_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

