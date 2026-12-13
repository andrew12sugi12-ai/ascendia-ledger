-- Step 3 of PPN support: output VAT on a sale.
-- totalAmount stays the NET goods subtotal (revenue); the customer owes
-- totalAmount + ppnAmount. isPpn marks a sale that carries a Faktur Pajak;
-- fakturNumber holds the NSFP entered from Coretax.

ALTER TABLE "Sale" ADD COLUMN "isPpn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Sale" ADD COLUMN "ppnAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
ALTER TABLE "Sale" ADD COLUMN "fakturNumber" TEXT;
