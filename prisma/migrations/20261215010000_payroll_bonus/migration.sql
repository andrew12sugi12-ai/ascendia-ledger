-- Add a bonus / THR earnings column to payroll items.
ALTER TABLE "PayrollItem" ADD COLUMN "bonus" DECIMAL(18,2) NOT NULL DEFAULT 0;
