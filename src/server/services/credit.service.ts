import { prisma } from "@/lib/prisma";
import { SaleStatus } from "@/generated/prisma";
import { creditProblems, type CreditSnapshot } from "@/lib/credit";
import { CreditLimitError } from "@/server/errors";
import {
  balanceOf,
  hasOverdue,
  loadCustomerAccounts,
  type CustomerAccount,
} from "@/server/services/balances.service";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";

// Credit orders waiting for approval, per customer. They are not a debt, but will
// be the moment they are approved, so they use up the limit already.
async function pendingCreditOrders(customerId?: string) {
  const rows = await prisma.sale.groupBy({
    by: ["customerId"],
    where: {
      customerId,
      status: SaleStatus.PENDING,
      paymentAccount: { code: POSTING_ACCOUNTS.receivable.code },
    },
    _sum: { totalAmount: true, ppnAmount: true },
  });
  return new Map(
    rows.map((r) => [r.customerId, Number(r._sum.totalAmount ?? 0) + Number(r._sum.ppnAmount ?? 0)])
  );
}

const snapshot = (c: CustomerAccount, pendingOrders = 0): CreditSnapshot => ({
  creditLimit: Number(c.creditLimit),
  cashOnly: c.cashOnly,
  termDays: c.termDays,
  receivable: balanceOf(c),
  pendingOrders,
  hasOverdue: hasOverdue(c),
});

/** Every customer's credit standing, for the sale form and the approvals page. */
export async function getCreditSnapshotMap(): Promise<Record<string, CreditSnapshot>> {
  const [customers, pending] = await Promise.all([loadCustomerAccounts(), pendingCreditOrders()]);
  return Object.fromEntries(customers.map((c) => [c.id, snapshot(c, pending.get(c.id))]));
}

/**
 * Refuse a sale that would raise a toko's debt against its credit rules, unless
 * someone confirmed it. `charge` is what the toko will owe extra, PPN included.
 * A sale that is paid on the spot raises no debt and always passes.
 */
export async function assertCreditOk(
  customerId: string,
  paymentAccountId: string,
  charge: number,
  override = false
) {
  if (override || charge <= 0) return;
  const account = await prisma.account.findUnique({
    where: { id: paymentAccountId },
    select: { code: true },
  });
  if (account?.code !== POSTING_ACCOUNTS.receivable.code) return;

  const [[customer], pending] = await Promise.all([
    loadCustomerAccounts({ id: customerId }),
    pendingCreditOrders(customerId),
  ]);
  if (!customer) return;
  const reasons = creditProblems(snapshot(customer, pending.get(customerId)), charge);
  if (reasons.length > 0) throw new CreditLimitError(reasons);
}
