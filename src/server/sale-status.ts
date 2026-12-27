import { SaleStatus } from "@/generated/prisma";
import { invoiceDueDate } from "@/lib/due";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";

// A sale only reaches the ledger, the stock count and the customer's debt once
// it is approved. Orders still waiting for approval, and rejected ones, live in
// the same table — so anything that adds up sales, receivables, tax or stock
// movement must filter on this.
export const POSTED: SaleStatus[] = [SaleStatus.APPROVED, SaleStatus.DELIVERED];

export function isPosted(status: SaleStatus) {
  return POSTED.includes(status);
}

/**
 * A return the warehouse is still waiting for isn't booked: it has no entry yet.
 * Anything that adds up returned goods or money must filter on this.
 */
export const RETURN_POSTED = { revenueJournalEntryId: { not: null } };

/** Billed to the customer's account, not paid on the spot. */
export const isOnCredit = (sale: { paymentAccount: { code: string } }) =>
  sale.paymentAccount.code === POSTING_ACCOUNTS.receivable.code;

/** When an invoice must be paid, or null when it was paid on the spot. */
export function dueDateOf(sale: {
  date: Date;
  dueDate: Date | null;
  paymentAccount: { code: string };
  customer: { termDays: number };
}) {
  return isOnCredit(sale) ? invoiceDueDate(sale, sale.customer.termDays) : null;
}
