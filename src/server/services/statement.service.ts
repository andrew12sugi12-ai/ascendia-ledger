import { prisma } from "@/lib/prisma";
import { RebateStatus } from "@/generated/prisma";
import { formatIDR } from "@/lib/currency";
import { loadCustomerAccounts, openItems } from "@/server/services/balances.service";

// A customer's statement of account (Surat Tagihan): every invoice that is not
// fully paid yet, with its due date and what is left of it.

export async function getCustomerStatement(customerId: string) {
  const [[customer], rebates] = await Promise.all([
    loadCustomerAccounts({ id: customerId }),
    prisma.customerRebate.findMany({
      where: { customerId, status: RebateStatus.APPLIED },
      select: { year: true, quarter: true, amount: true },
      orderBy: [{ year: "asc" }, { quarter: "asc" }],
    }),
  ]);
  if (!customer) return null;

  const items = openItems(customer).map((d) => ({
    no: d.ref ?? "Saldo awal",
    date: d.date,
    dueDate: d.due,
    open: d.open,
  }));
  return {
    customer: {
      id: customer.id,
      name: customer.name,
      address: customer.address,
      phone: customer.phone,
    },
    items,
    /** The open amounts are what is left after these. Shown so the toko sees they were given. */
    rebateNote:
      rebates.length > 0
        ? `Sudah dipotong rabat volume ${rebates
            .map((r) => `${r.year} Q${r.quarter} (${formatIDR(r.amount)})`)
            .join(", ")}.`
        : null,
    total: Math.round(items.reduce((s, i) => s + i.open, 0) * 100) / 100,
    asOf: new Date(),
  };
}
