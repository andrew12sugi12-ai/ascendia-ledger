-- Whole-nota discount (potongan) on a sale. discountAmount is the resolved
-- Rupiah value; discountRatePct records the % when entered as a rate. totalAmount
-- now holds the net goods value AFTER the discount; PPN is charged on that net.

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN "discountAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "discountRatePct" DECIMAL(7,4);
