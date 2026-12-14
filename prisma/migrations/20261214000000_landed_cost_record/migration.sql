-- A stored LandedCost record per import-cost entry, linked to its purchase and
-- journal, so the purchase detail page can list the import costs applied to it.

CREATE TABLE "LandedCost" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "freight" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "insurance" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "beaMasuk" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "ppnImpor" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "toInventory" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "toCOGS" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "journalEntryId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LandedCost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LandedCost_journalEntryId_key" ON "LandedCost"("journalEntryId");
CREATE INDEX "LandedCost_purchaseId_idx" ON "LandedCost"("purchaseId");

ALTER TABLE "LandedCost" ADD CONSTRAINT "LandedCost_purchaseId_fkey"
    FOREIGN KEY ("purchaseId") REFERENCES "Purchase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LandedCost" ADD CONSTRAINT "LandedCost_journalEntryId_fkey"
    FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
