-- AlterTable
ALTER TABLE "Salesman" ADD COLUMN "userId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Salesman_userId_key" ON "Salesman"("userId");
