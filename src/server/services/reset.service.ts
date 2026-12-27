import { prisma } from "@/lib/prisma";
import { logAudit } from "@/server/services/audit.service";

/**
 * Wipe everything that was entered, so that the books start clean. Kept: logins,
 * salesmen, the chart of accounts, secure notes and the audit log. It all goes or
 * nothing does.
 */
export async function resetAllData(adminId: string) {
  await prisma.$transaction(
    async (tx) => {
      // Records go before the ones they point at. Lines, installments, WhatsApp
      // messages and the like disappear together with what they belong to.
      await tx.deliveryNote.deleteMany();
      await tx.salesReturn.deleteMany();
      await tx.landedCost.deleteMany();
      await tx.sale.deleteMany();
      await tx.purchase.deleteMany();
      await tx.payment.deleteMany();
      await tx.purchaseOrder.deleteMany();
      await tx.recurringExpense.deleteMany();
      await tx.customerRebate.deleteMany();
      await tx.expenseRequest.deleteMany();
      await tx.assemblyOrder.deleteMany();
      await tx.loan.deleteMany();
      await tx.fixedAsset.deleteMany();
      await tx.payrollRun.deleteMany();
      await tx.employee.deleteMany();
      await tx.bankStatement.deleteMany();
      await tx.bankMatch.deleteMany();
      await tx.journalEntry.deleteMany();
      await tx.productComponent.deleteMany();
      await tx.product.deleteMany();
      await tx.customer.deleteMany();
      await tx.supplier.deleteMany();
      await tx.periodLock.deleteMany();
      await tx.user.updateMany({ data: { failedLoginCount: 0, lockedUntil: null } });
      await logAudit("RESET_ALL_DATA", {}, adminId, tx);
    },
    // Years of data take longer than the few seconds a normal change may take.
    { timeout: 120_000 }
  );
}
