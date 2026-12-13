-- Tax identity (Step 1 of PPN support): NPWP on trading partners.
-- Customer.npwp  -> required on the Faktur Pajak issued to this buyer.
-- Supplier.npwp  -> lets us capture input PPN (PPN Masukan) from their faktur.
-- Stored as digits only; null = no NPWP.

ALTER TABLE "Customer" ADD COLUMN "npwp" TEXT;
ALTER TABLE "Supplier" ADD COLUMN "npwp" TEXT;
