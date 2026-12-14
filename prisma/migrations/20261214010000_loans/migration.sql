-- Loans module v1 (pinjaman): a Loan with its repayment schedule
-- (LoanInstallment). IDR, payable only. Disbursement and each payment post
-- double-entry journals.

-- CreateEnum
CREATE TYPE "LoanLenderType" AS ENUM ('BANK', 'LEASING', 'SHAREHOLDER', 'AFFILIATE', 'OTHER');
CREATE TYPE "LoanInterestMethod" AS ENUM ('FLAT', 'ANUITAS', 'EFEKTIF');
CREATE TYPE "LoanRepaymentFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'BULLET');
CREATE TYPE "LoanRateType" AS ENUM ('FIXED', 'FLOATING');
CREATE TYPE "LoanStatus" AS ENUM ('ACTIVE', 'PAID_OFF', 'DEFAULTED', 'CANCELLED');
CREATE TYPE "LoanInstallmentStatus" AS ENUM ('PENDING', 'PAID', 'OVERDUE');

-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_DISBURSEMENT';
ALTER TYPE "JournalSourceType" ADD VALUE 'LOAN_PAYMENT';

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "reference" TEXT,
    "lenderName" TEXT NOT NULL,
    "lenderType" "LoanLenderType" NOT NULL DEFAULT 'BANK',
    "principal" DECIMAL(18,2) NOT NULL,
    "annualInterestRate" DECIMAL(9,6) NOT NULL,
    "rateType" "LoanRateType" NOT NULL DEFAULT 'FIXED',
    "interestMethod" "LoanInterestMethod" NOT NULL DEFAULT 'ANUITAS',
    "frequency" "LoanRepaymentFrequency" NOT NULL DEFAULT 'MONTHLY',
    "termMonths" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "firstDueDate" TIMESTAMP(3) NOT NULL,
    "loanAccountId" TEXT NOT NULL,
    "disbursementAccountId" TEXT NOT NULL,
    "interestAccountId" TEXT NOT NULL,
    "disbursementJournalEntryId" TEXT,
    "status" "LoanStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LoanInstallment" (
    "id" TEXT NOT NULL,
    "loanId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "principalDue" DECIMAL(18,2) NOT NULL,
    "interestDue" DECIMAL(18,2) NOT NULL,
    "totalDue" DECIMAL(18,2) NOT NULL,
    "status" "LoanInstallmentStatus" NOT NULL DEFAULT 'PENDING',
    "paidAt" TIMESTAMP(3),
    "paidAmount" DECIMAL(18,2),
    "paymentJournalEntryId" TEXT,
    CONSTRAINT "LoanInstallment_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE UNIQUE INDEX "Loan_disbursementJournalEntryId_key" ON "Loan"("disbursementJournalEntryId");
CREATE INDEX "Loan_status_idx" ON "Loan"("status");
CREATE INDEX "Loan_lenderType_idx" ON "Loan"("lenderType");
CREATE UNIQUE INDEX "LoanInstallment_paymentJournalEntryId_key" ON "LoanInstallment"("paymentJournalEntryId");
CREATE UNIQUE INDEX "LoanInstallment_loanId_sequence_key" ON "LoanInstallment"("loanId", "sequence");
CREATE INDEX "LoanInstallment_loanId_idx" ON "LoanInstallment"("loanId");
CREATE INDEX "LoanInstallment_dueDate_idx" ON "LoanInstallment"("dueDate");
CREATE INDEX "LoanInstallment_status_idx" ON "LoanInstallment"("status");

-- Foreign keys
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_loanAccountId_fkey" FOREIGN KEY ("loanAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_disbursementAccountId_fkey" FOREIGN KEY ("disbursementAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_interestAccountId_fkey" FOREIGN KEY ("interestAccountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_disbursementJournalEntryId_fkey" FOREIGN KEY ("disbursementJournalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LoanInstallment" ADD CONSTRAINT "LoanInstallment_loanId_fkey" FOREIGN KEY ("loanId") REFERENCES "Loan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoanInstallment" ADD CONSTRAINT "LoanInstallment_paymentJournalEntryId_fkey" FOREIGN KEY ("paymentJournalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Interest expense account for loan payments (idempotent).
INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance", "expenseCategory", "isActive", "createdAt")
VALUES ('seed_acct_loan_interest', '6080', 'Biaya Bunga Pinjaman (Interest Expense)', 'EXPENSE', 'DEBIT', 'OTHER', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
