-- Step 3 follow-up: PPN reversed on a sales return (nota kredit).
-- When the original sale had PPN, a return reverses the output VAT too:
--   Dr Retur Penjualan (net) + Dr PPN Keluaran (ppn)  Cr AR/cash (gross).

ALTER TABLE "SalesReturn" ADD COLUMN "ppnAmount" DECIMAL(18,2) NOT NULL DEFAULT 0;
