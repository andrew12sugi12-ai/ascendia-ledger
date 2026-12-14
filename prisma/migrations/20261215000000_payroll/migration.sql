-- Payroll v1: Employee master + monthly PayrollRun with per-employee
-- PayrollItem lines. Posting writes one journal (salary expense / cash + the
-- deduction payables).

-- CreateEnum
CREATE TYPE "PayrollRunStatus" AS ENUM ('DRAFT', 'POSTED');

-- AlterEnum
ALTER TYPE "JournalSourceType" ADD VALUE 'PAYROLL';

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" TEXT,
    "baseSalary" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "npwp" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollRun" (
    "id" TEXT NOT NULL,
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "payDate" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'DRAFT',
    "cashAccountId" TEXT,
    "journalEntryId" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "postedAt" TIMESTAMP(3),
    CONSTRAINT "PayrollRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PayrollItem" (
    "id" TEXT NOT NULL,
    "payrollRunId" TEXT NOT NULL,
    "employeeId" TEXT,
    "employeeName" TEXT NOT NULL,
    "position" TEXT,
    "grossSalary" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "allowances" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deductionBpjs" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deductionPph21" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "deductionOther" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "netPay" DECIMAL(18,2) NOT NULL DEFAULT 0,
    CONSTRAINT "PayrollItem_pkey" PRIMARY KEY ("id")
);

-- Indexes
CREATE INDEX "Employee_active_idx" ON "Employee"("active");
CREATE UNIQUE INDEX "PayrollRun_journalEntryId_key" ON "PayrollRun"("journalEntryId");
CREATE UNIQUE INDEX "PayrollRun_periodYear_periodMonth_key" ON "PayrollRun"("periodYear", "periodMonth");
CREATE INDEX "PayrollRun_status_idx" ON "PayrollRun"("status");
CREATE INDEX "PayrollItem_payrollRunId_idx" ON "PayrollItem"("payrollRunId");
CREATE INDEX "PayrollItem_employeeId_idx" ON "PayrollItem"("employeeId");

-- Foreign keys
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_cashAccountId_fkey" FOREIGN KEY ("cashAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PayrollRun" ADD CONSTRAINT "PayrollRun_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PayrollItem" ADD CONSTRAINT "PayrollItem_payrollRunId_fkey" FOREIGN KEY ("payrollRunId") REFERENCES "PayrollRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PayrollItem" ADD CONSTRAINT "PayrollItem_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Deduction payable accounts for payroll (idempotent).
INSERT INTO "Account" ("id", "code", "name", "type", "normalBalance", "isActive", "createdAt") VALUES
  ('seed_acct_bpjs_payable', '2250', 'Hutang BPJS', 'LIABILITY', 'CREDIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_pph21_payable', '2260', 'Hutang PPh 21', 'LIABILITY', 'CREDIT', true, CURRENT_TIMESTAMP),
  ('seed_acct_payroll_other', '2270', 'Hutang Potongan Gaji Lainnya', 'LIABILITY', 'CREDIT', true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;
