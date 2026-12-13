-- Step 2 of PPN support: the GL accounts PPN flows through.
-- Idempotent — ON CONFLICT (code) DO NOTHING leaves any existing account alone.
--   1300 PPN Masukan  (Input VAT)  — ASSET,     claimable on purchases
--   2210 PPN Keluaran (Output VAT) — LIABILITY, collected on sales
--   2220 Utang PPN    (VAT Payable)— LIABILITY, net settled to DJP monthly

INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance")
VALUES
  ('seed_acct_ppn_masukan',  '1300', 'PPN Masukan (Input VAT)',   'ASSET',     'DEBIT'),
  ('seed_acct_ppn_keluaran', '2210', 'PPN Keluaran (Output VAT)', 'LIABILITY', 'CREDIT'),
  ('seed_acct_ppn_payable',  '2220', 'Utang PPN (VAT Payable)',   'LIABILITY', 'CREDIT')
ON CONFLICT ("code") DO NOTHING;
