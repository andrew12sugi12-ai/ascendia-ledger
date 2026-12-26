import { prisma } from "@/lib/prisma";
import { PaymentType } from "@/generated/prisma";

// A customer's statement of account (Surat Tagihan): every still-open invoice
// with its due date and remaining balance, plus the total hutang. Payments are
// not allocated per invoice in this system, so — exactly like the aging report —
// total credits (receipts + AR-settled returns) are applied oldest-first (FIFO)
// to work out which invoices remain open and by how much.

const AR_ACCOUNT_CODE = "1100";

export type StatementItem = {
  no: string; // invoice reference / short id, or "Saldo awal" for opening balance
  saleId: string | null;
  date: Date | null;
  dueDate: Date | null;
  gross: number; // original amount (incl. PPN)
  open: number; // remaining after FIFO credits
};

export type StatementCredit = {
  label: string;
  amount: number;
};

export type CustomerStatement = {
  customer: { id: string; name: string; address: string | null; phone: string | null };
  items: StatementItem[];
  rebateCredits: StatementCredit[]; // applied volume rebates netted into the balance
  total: number; // sum of open items (= current receivable)
  count: number;
  asOf: Date;
};

export async function getCustomerStatement(customerId: string): Promise<CustomerStatement | null> {
  const [customer, sales, receipts, returns, rebates] = await Promise.all([
    prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, address: true, phone: true, openingBalance: true },
    }),
    prisma.sale.findMany({
      where: { customerId, paymentAccount: { code: AR_ACCOUNT_CODE } },
      select: { id: true, reference: true, date: true, dueDate: true, totalAmount: true, ppnAmount: true },
      orderBy: { date: "asc" },
    }),
    prisma.payment.aggregate({
      where: {
        customerId,
        type: PaymentType.CUSTOMER_RECEIPT,
        OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }],
      },
      _sum: { amount: true },
    }),
    prisma.salesReturn.aggregate({
      where: { customerId, settledToAR: true },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    prisma.customerRebate.findMany({
      where: { customerId, status: "APPLIED" },
      select: { year: true, quarter: true, amount: true, appliedAt: true },
      orderBy: [{ year: "asc" }, { quarter: "asc" }],
    }),
  ]);
  if (!customer) return null;

  const rebateCredits: StatementCredit[] = rebates.map((rb) => ({
    label: `Rabat Volume ${rb.year} Q${rb.quarter}`,
    amount: Number(rb.amount),
  }));
  const rebateTotal = rebateCredits.reduce((s, r) => s + r.amount, 0);

  const credits =
    Number(receipts._sum.amount ?? 0) +
    Number(returns._sum.totalAmount ?? 0) +
    Number(returns._sum.ppnAmount ?? 0) +
    rebateTotal;

  const debits: Omit<StatementItem, "open">[] = [];
  const opening = Number(customer.openingBalance ?? 0);
  if (opening > 0) {
    debits.push({ no: "Saldo awal", saleId: null, date: null, dueDate: null, gross: opening });
  }
  for (const s of sales) {
    debits.push({
      no: s.reference || s.id.slice(0, 8).toUpperCase(),
      saleId: s.id,
      date: s.date,
      dueDate: s.dueDate ?? s.date,
      gross: Number(s.totalAmount) + Number(s.ppnAmount),
    });
  }
  // Oldest-first; a null due date (opening balance) sorts oldest — matches the
  // aging engine.
  debits.sort((a, b) => (a.dueDate ? a.dueDate.getTime() : 0) - (b.dueDate ? b.dueDate.getTime() : 0));

  let remaining = credits;
  const items: StatementItem[] = [];
  for (const d of debits) {
    const applied = Math.min(d.gross, remaining);
    remaining -= applied;
    const open = Math.round((d.gross - applied) * 100) / 100;
    if (open <= 0) continue;
    items.push({ ...d, open });
  }
  const total = Math.round(items.reduce((s, i) => s + i.open, 0) * 100) / 100;

  return {
    customer: { id: customer.id, name: customer.name, address: customer.address, phone: customer.phone },
    items,
    rebateCredits,
    total,
    count: items.length,
    asOf: new Date(),
  };
}
