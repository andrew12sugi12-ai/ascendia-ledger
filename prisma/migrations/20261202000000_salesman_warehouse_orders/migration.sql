-- CreateEnum
CREATE TYPE "DeliveryNoteStatus" AS ENUM ('DRAFT', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('PENDING', 'APPROVED', 'DELIVERED', 'REJECTED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "Role" ADD VALUE 'WAREHOUSE';
ALTER TYPE "Role" ADD VALUE 'SALESMAN';

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_cogsJournalEntryId_fkey";

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_revenueJournalEntryId_fkey";

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "reservedQty" DECIMAL(18,3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Purchase" ADD COLUMN     "receiptDiscrepancy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "receiptNote" TEXT,
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "receivedById" TEXT;

-- AlterTable
ALTER TABLE "PurchaseLine" ADD COLUMN     "receivedQty" DECIMAL(18,3);

-- AlterTable
ALTER TABLE "Sale" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedById" TEXT,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "status" "SaleStatus" NOT NULL DEFAULT 'APPROVED',
ALTER COLUMN "revenueJournalEntryId" DROP NOT NULL,
ALTER COLUMN "cogsJournalEntryId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SalesReturn" ADD COLUMN     "receiptDiscrepancy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "receiptNote" TEXT,
ADD COLUMN     "receivedAt" TIMESTAMP(3),
ADD COLUMN     "receivedById" TEXT;

-- AlterTable
ALTER TABLE "SalesReturnLine" ADD COLUMN     "receivedQty" DECIMAL(18,3);

-- CreateTable
CREATE TABLE "DeliveryNote" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" "DeliveryNoteStatus" NOT NULL DEFAULT 'DRAFT',
    "deliveredAt" TIMESTAMP(3),
    "driver" TEXT,
    "vehicle" TEXT,
    "notes" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryNote_number_key" ON "DeliveryNote"("number");

-- CreateIndex
CREATE INDEX "DeliveryNote_saleId_idx" ON "DeliveryNote"("saleId");

-- CreateIndex
CREATE INDEX "DeliveryNote_date_idx" ON "DeliveryNote"("date");

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_revenueJournalEntryId_fkey" FOREIGN KEY ("revenueJournalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_cogsJournalEntryId_fkey" FOREIGN KEY ("cogsJournalEntryId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryNote" ADD CONSTRAINT "DeliveryNote_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

