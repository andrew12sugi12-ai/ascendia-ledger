-- Free-form memo on an account (e.g. a bank-portal URL like BCA Bisnis).
-- Not a secret; the secure-notes vault handles credentials.

ALTER TABLE "Account" ADD COLUMN "notes" TEXT;
