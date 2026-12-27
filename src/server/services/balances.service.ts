import { prisma } from "@/lib/prisma";
import {
  GiroStatus,
  JournalSourceType,
  PaymentType,
  RebateStatus,
  type Prisma,
} from "@/generated/prisma";
import { allocateOldestFirst, dayDiff } from "@/lib/dashboard-math";
import { invoiceDueDate, isPastDue } from "@/lib/due";
import { arrivals, isExpected, orderStatus, settleDeposit } from "@/lib/purchase-order";
import { POSTED, RETURN_POSTED } from "@/server/sale-status";
import { listNetSales, soldByProduct } from "@/server/services/net-sales.service";
import { openingMemo } from "@/server/services/opening-balance.service";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";

// What customers owe us and what we owe suppliers. Every page, report and
// dashboard that shows a debt starts from the two loaders below, so none of them
// can disagree about who owes what.

const cents = (n: number) => Math.round(n * 100) / 100;

/** Something billed on credit: an invoice, a supplier's bill or an opening balance. */
export type Debit = {
  /** The sale or purchase. Null for an opening balance, which has neither. */
  id: string | null;
  ref: string | null;
  date: Date | null;
  /** Null for an opening balance: it was owed before this system was set up. */
  due: Date | null;
  /** A payment date was really agreed, so being late means something. */
  hasTerms: boolean;
  amount: number;
};

/** What was billed, and the total that payments, returns and rebates took off. */
export type DebtAccount = { debits: Debit[]; credit: number };

/** What is still unpaid: money that came in settles the oldest item first. */
export const openItems = (a: DebtAccount) => allocateOldestFirst(a.debits, a.credit);

/** What is owed in total. Negative when more was paid than billed. */
export const balanceOf = (a: DebtAccount) =>
  cents(a.debits.reduce((s, d) => s + d.amount, 0) - a.credit);

/** Has an unpaid invoice past its agreed date, however old the paid ones are. */
export const hasOverdue = (a: DebtAccount) =>
  openItems(a).some((d) => d.hasTerms && d.due && isPastDue(d.due));

// An order is not a debt until it is approved.
const CREDIT_SALE = {
  status: { in: POSTED },
  paymentAccount: { code: POSTING_ACCOUNTS.receivable.code },
} satisfies Prisma.SaleWhereInput;

const CREDIT_PURCHASE = {
  paymentAccount: { code: POSTING_ACCOUNTS.payable.code },
} satisfies Prisma.PurchaseWhereInput;

// A giro that bounced paid nothing, so what it had settled is open again.
const RECEIPT = {
  type: PaymentType.CUSTOMER_RECEIPT,
  OR: [{ giroStatus: null }, { giroStatus: { not: GiroStatus.BOUNCED } }],
} satisfies Prisma.PaymentWhereInput;

const refOf = (doc: { id: string; reference: string | null }) =>
  doc.reference || doc.id.slice(0, 8).toUpperCase();

const openingDebit = (amount: number): Debit[] =>
  amount > 0
    ? [{ id: null, ref: null, date: null, due: null, hasTerms: false, amount }]
    : [];

/** The names whose opening balance was only entered after `asOf`. */
async function openedAfter(names: string[], asOf: Date | undefined) {
  if (!asOf) return new Set<string>();
  const entries = await prisma.journalEntry.findMany({
    where: {
      sourceType: JournalSourceType.MANUAL,
      date: { gt: asOf },
      memo: { in: names.map(openingMemo) },
    },
    select: { memo: true },
  });
  const memos = new Set(entries.map((e) => e.memo));
  return new Set(names.filter((n) => memos.has(openingMemo(n))));
}

/** Giros that have bounced since, but still counted as paid on `asOf`. */
async function bouncedAfter(customer: Prisma.CustomerWhereInput, asOf: Date | undefined) {
  if (!asOf) return [];
  const giros = await prisma.payment.findMany({
    where: { customer, giroStatus: GiroStatus.BOUNCED, date: { lte: asOf } },
    select: { customerId: true, amount: true, clearJournalEntryId: true },
  });
  const entries = await prisma.journalEntry.findMany({
    where: {
      id: { in: giros.flatMap((g) => g.clearJournalEntryId ?? []) },
      date: { gt: asOf },
    },
    select: { id: true },
  });
  const later = new Set(entries.map((e) => e.id));
  return giros.filter((g) => g.clearJournalEntryId && later.has(g.clearJournalEntryId));
}

/** Customers and their debt: today, or as it stood at the end of a past day. */
export async function loadCustomerAccounts(customer: Prisma.CustomerWhereInput = {}, asOf?: Date) {
  const date = { lte: asOf };
  const [customers, sales, receipts, bounced, returns, rebates] = await Promise.all([
    prisma.customer.findMany({ where: customer, orderBy: { name: "asc" } }),
    prisma.sale.findMany({
      where: { ...CREDIT_SALE, customer, date },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        reference: true,
        customerId: true,
        date: true,
        dueDate: true,
        totalAmount: true,
        ppnAmount: true,
      },
    }),
    prisma.payment.groupBy({
      by: ["customerId"],
      where: { ...RECEIPT, customer, date },
      _sum: { amount: true },
    }),
    bouncedAfter(customer, asOf),
    prisma.salesReturn.groupBy({
      by: ["customerId"],
      where: { ...RETURN_POSTED, settledToAR: true, customer, date },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    prisma.customerRebate.groupBy({
      by: ["customerId"],
      where: { status: RebateStatus.APPLIED, customer, appliedAt: date },
      _sum: { amount: true },
    }),
  ]);
  const notYetOpened = await openedAfter(
    customers.map((c) => c.name),
    asOf
  );

  const accounts = customers.map((c) => ({
    ...c,
    debits: notYetOpened.has(c.name) ? [] : openingDebit(Number(c.openingBalance)),
    credit: 0,
  }));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const s of sales) {
    const account = byId.get(s.customerId);
    account?.debits.push({
      id: s.id,
      ref: refOf(s),
      date: s.date,
      due: invoiceDueDate(s, account.termDays),
      hasTerms: s.dueDate !== null || account.termDays > 0,
      amount: Number(s.totalAmount) + Number(s.ppnAmount),
    });
  }
  const credit = (id: string | null, ...amounts: (Prisma.Decimal | null)[]) => {
    const account = id ? byId.get(id) : undefined;
    if (account) account.credit += amounts.reduce((s, a) => s + Number(a ?? 0), 0);
  };
  for (const r of receipts) credit(r.customerId, r._sum.amount);
  for (const g of bounced) credit(g.customerId, g.amount);
  for (const r of returns) credit(r.customerId, r._sum.totalAmount, r._sum.ppnAmount);
  for (const r of rebates) credit(r.customerId, r._sum.amount);
  return accounts;
}

export type CustomerAccount = Awaited<ReturnType<typeof loadCustomerAccounts>>[number];

/** Deposits for goods on order, with what had arrived and was closed by `asOf`. */
async function loadDeposits(supplier: Prisma.SupplierWhereInput, asOf?: Date) {
  const date = { lte: asOf };
  const orders = await prisma.purchaseOrder.findMany({
    where: { supplier, deposits: { some: { date } } },
    include: {
      lines: true,
      deposits: { where: { date }, select: { amount: true } },
      purchases: { where: { date }, select: { id: true, lines: true } },
    },
  });
  return orders.map((o) => {
    const closed = o.closedAt !== null && (!asOf || o.closedAt <= asOf);
    return {
      supplierId: o.supplierId,
      amount: cents(o.deposits.reduce((s, d) => s + Number(d.amount), 0)),
      bills: new Set(o.purchases.map((p) => p.id)),
      waiting: isExpected(orderStatus(arrivals(o.lines, o.purchases), closed)),
    };
  });
}

/**
 * Suppliers and what we owe them: today, or as it stood at the end of a past day.
 * A deposit comes off the bills of its own order. While goods are still to come, the
 * part of it that isn't used is `held`: it pays no other bill.
 */
export async function loadSupplierAccounts(supplier: Prisma.SupplierWhereInput = {}, asOf?: Date) {
  const date = { lte: asOf };
  const [suppliers, purchases, payments, deposits] = await Promise.all([
    prisma.supplier.findMany({ where: supplier, orderBy: { name: "asc" } }),
    prisma.purchase.findMany({
      where: { ...CREDIT_PURCHASE, supplier, date },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        reference: true,
        supplierId: true,
        date: true,
        dueDate: true,
        totalAmount: true,
      },
    }),
    prisma.payment.groupBy({
      by: ["supplierId"],
      where: { type: PaymentType.SUPPLIER_PAYMENT, purchaseOrderId: null, supplier, date },
      _sum: { amount: true },
    }),
    loadDeposits(supplier, asOf),
  ]);
  const notYetOpened = await openedAfter(
    suppliers.map((s) => s.name),
    asOf
  );

  const accounts = suppliers.map((s) => ({
    ...s,
    debits: notYetOpened.has(s.name) ? [] : openingDebit(Number(s.openingBalance)),
    credit: 0,
    held: 0,
  }));
  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const p of purchases) {
    byId.get(p.supplierId)?.debits.push({
      id: p.id,
      ref: refOf(p),
      date: p.date,
      due: p.dueDate ?? p.date,
      hasTerms: p.dueDate !== null,
      amount: Number(p.totalAmount),
    });
  }
  for (const p of payments) {
    const account = p.supplierId ? byId.get(p.supplierId) : undefined;
    if (account) account.credit += Number(p._sum.amount ?? 0);
  }
  for (const d of deposits) {
    const account = byId.get(d.supplierId);
    if (!account) continue;
    const own = account.debits.filter((bill) => bill.id && d.bills.has(bill.id));
    const { bills, held, extra } = settleDeposit(d.amount, own, d.waiting);
    const left = new Map(bills.map((bill) => [bill.id, bill]));
    account.debits = account.debits.map((bill) => left.get(bill.id) ?? bill);
    account.held = cents(account.held + held);
    account.credit = cents(account.credit + extra);
  }
  return accounts;
}

export type SupplierAccount = Awaited<ReturnType<typeof loadSupplierAccounts>>[number];

/** What Hutang Dagang says about these suppliers, where a deposit counts as paid. */
export const ledgerDebt = (suppliers: SupplierAccount[]) =>
  cents(suppliers.reduce((sum, s) => sum + balanceOf(s) - s.held, 0));

export type OpenDocument = {
  open: number;
  /** Days past its due date; 0 when it is still in time. */
  daysLate: number;
};

/** What is still unpaid on each document of these accounts, by sale or purchase id. */
export function openDocuments(accounts: DebtAccount[], now = new Date()) {
  const open = new Map<string, OpenDocument>();
  for (const item of accounts.flatMap(openItems)) {
    if (!item.id) continue;
    open.set(item.id, {
      open: item.open,
      daysLate: item.due ? Math.max(0, dayDiff(item.due, now)) : 0,
    });
  }
  return open;
}

/** The ids a list page shows for "not paid yet" or "overdue". */
export const openIds = (open: Map<string, OpenDocument>, onlyLate: boolean) =>
  [...open].filter(([, d]) => !onlyLate || d.daysLate > 0).map(([id]) => id);

// ── Aging ───────────────────────────────────────────────────────────────────

export type Aging = { b0_30: number; b31_60: number; b61_90: number; b90: number; total: number };

/** What is still unpaid, split by how many days past its due date it is. */
export function computeAging(debits: { due: Date | null; amount: number }[], credit: number): Aging {
  const now = new Date();
  const out: Aging = { b0_30: 0, b31_60: 0, b61_90: 0, b90: 0, total: 0 };
  for (const { due, open } of allocateOldestFirst(debits, credit)) {
    // An opening balance has no date to count from.
    const late = due ? dayDiff(due, now) : 0;
    out[late <= 30 ? "b0_30" : late <= 60 ? "b31_60" : late <= 90 ? "b61_90" : "b90"] += open;
    out.total += open;
  }
  return out;
}

/** Aging per customer, grouped by region: province, city, name. No region comes last. */
export async function listCustomerAging() {
  const last = "￿";
  const byRegion = (a: CustomerAccount, b: CustomerAccount) =>
    (a.province ?? last).localeCompare(b.province ?? last, "id") ||
    (a.city ?? last).localeCompare(b.city ?? last, "id") ||
    a.name.localeCompare(b.name, "id");
  return (await loadCustomerAccounts()).sort(byRegion).map((c) => ({
    id: c.id,
    name: c.name,
    phone: c.phone,
    province: c.province,
    city: c.city,
    balance: balanceOf(c),
    ...computeAging(c.debits, c.credit),
  }));
}

export async function listSupplierAging() {
  return (await loadSupplierAccounts()).map((s) => ({
    id: s.id,
    name: s.name,
    phone: s.phone,
    balance: balanceOf(s),
    ...computeAging(s.debits, s.credit),
  }));
}

export type CustomerArSummary = {
  id: string;
  name: string;
  phone: string | null;
  receivable: number; // everything still open
  pastDue: number; // the part that should have been paid by now, opening balance included
  dueSoon: number; // the part that falls due within 7 days
  oldestDueDate: Date | null; // of the invoices that are past due
  nearestDueDate: Date | null; // of all open invoices
  daysOverdue: number; // 0 when only an opening balance is past due: it has no date
};

/** What each customer still has to pay, and when. */
export async function listCustomerArSummary(
  customer: Prisma.CustomerWhereInput = {}
): Promise<CustomerArSummary[]> {
  const now = new Date();
  return (await loadCustomerAccounts(customer)).map((c) => {
    const open = openItems(c);
    const total = (items: typeof open) => cents(items.reduce((s, d) => s + d.open, 0));
    const late = open.filter((d) => !d.due || isPastDue(d.due, now));
    const soon = open.filter((d) => d.due && !isPastDue(d.due, now) && dayDiff(now, d.due) <= 7);
    // `open` is sorted by due date, so the first dated item is the earliest.
    const firstDue = (items: typeof open) => items.find((d) => d.due)?.due ?? null;
    const oldestDueDate = firstDue(late);
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      receivable: total(open),
      pastDue: total(late),
      dueSoon: total(soon),
      oldestDueDate,
      nearestDueDate: firstDue(open),
      daysOverdue: oldestDueDate ? dayDiff(oldestDueDate, now) : 0,
    };
  });
}

// ── Kartu Piutang / Kartu Hutang ────────────────────────────────────────────

export type LedgerEntry = {
  /** Null for the opening balance. */
  date: Date | null;
  description: string;
  ref: string | null;
  debit: number;
  credit: number;
  balance: number;
  href: string | null;
};

type LedgerRow = Omit<LedgerEntry, "balance">;

/** Put the rows in date order and carry the balance down. */
function runningBalance(rows: LedgerRow[], side: "debit" | "credit") {
  const sign = side === "debit" ? 1 : -1;
  let balance = 0;
  const entries = rows
    .sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0))
    .map((row) => {
      balance = cents(balance + sign * (row.debit - row.credit));
      return { ...row, balance };
    });
  return { entries, balance };
}

// Kartu Piutang — a running-balance account statement for one customer.
export async function getCustomerLedger(customerId: string) {
  const [customer, sales, payments, returns, rebates] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId } }),
    prisma.sale.findMany({ where: { ...CREDIT_SALE, customerId }, orderBy: { date: "asc" } }),
    prisma.payment.findMany({ where: { ...RECEIPT, customerId }, orderBy: { date: "asc" } }),
    prisma.salesReturn.findMany({
      where: { customerId, ...RETURN_POSTED, settledToAR: true },
      orderBy: { date: "asc" },
    }),
    prisma.customerRebate.findMany({ where: { customerId, status: RebateStatus.APPLIED } }),
  ]);

  const opening = Number(customer?.openingBalance ?? 0);
  const none = { ref: null, debit: 0, credit: 0, href: null };
  const rows: LedgerRow[] = [
    ...(opening > 0 ? [{ ...none, date: null, description: "Saldo Awal", debit: opening }] : []),
    ...sales.map((s) => ({
      ...none,
      date: s.date,
      description: "Penjualan",
      ref: refOf(s),
      debit: Number(s.totalAmount) + Number(s.ppnAmount),
      href: `/sales/${s.id}/invoice`,
    })),
    ...payments.map((p) => ({
      ...none,
      date: p.date,
      description: `Pembayaran (${p.method.toLowerCase()})`,
      ref: p.reference || p.instrumentNumber,
      credit: Number(p.amount),
    })),
    ...returns.map((r) => ({
      ...none,
      date: r.date,
      description: "Retur / Nota Kredit",
      ref: r.number,
      credit: Number(r.totalAmount) + Number(r.ppnAmount),
      href: `/returns/${r.id}`,
    })),
    ...rebates.map((r) => ({
      ...none,
      date: r.appliedAt ?? r.updatedAt,
      description: `Rabat Volume ${r.year} Q${r.quarter}`,
      credit: Number(r.amount),
    })),
  ];
  return { customer, ...runningBalance(rows, "debit") };
}

// Kartu Hutang — running-balance account statement for one supplier.
export async function getSupplierLedger(supplierId: string) {
  const [supplier, purchases, payments] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId } }),
    prisma.purchase.findMany({
      where: { ...CREDIT_PURCHASE, supplierId },
      orderBy: { date: "asc" },
    }),
    prisma.payment.findMany({
      where: { supplierId, type: PaymentType.SUPPLIER_PAYMENT },
      orderBy: { date: "asc" },
      include: { purchaseOrder: { select: { id: true, number: true } } },
    }),
  ]);

  const opening = Number(supplier?.openingBalance ?? 0);
  const none = { ref: null, debit: 0, credit: 0, href: null };
  const rows: LedgerRow[] = [
    ...(opening > 0 ? [{ ...none, date: null, description: "Saldo Awal", credit: opening }] : []),
    ...purchases.map((p) => ({
      ...none,
      date: p.date,
      description: "Pembelian",
      ref: refOf(p),
      credit: Number(p.totalAmount),
      href: `/purchases/${p.id}`,
    })),
    ...payments.map((p) => ({
      ...none,
      date: p.date,
      description: p.purchaseOrder
        ? `Uang muka ${p.purchaseOrder.number}`
        : `Pembayaran (${p.method.toLowerCase()})`,
      ref: p.reference || p.instrumentNumber,
      debit: Number(p.amount),
      href: p.purchaseOrder && `/purchases/orders/${p.purchaseOrder.id}`,
    })),
  ];
  return { supplier, ...runningBalance(rows, "credit") };
}

// ── One customer, one supplier ──────────────────────────────────────────────

/** Names for a per-product total, the largest amount first. */
async function nameProducts(totals: Map<string, { quantity: number; amount: number }>) {
  const products = await prisma.product.findMany({
    where: { id: { in: [...totals.keys()] } },
    select: { id: true, sku: true, name: true },
  });
  return products
    .map((p) => ({ ...p, ...totals.get(p.id)! }))
    .filter((p) => p.quantity !== 0 || p.amount !== 0)
    .sort((a, b) => b.amount - a.amount);
}

const NEWEST_FIRST = [{ date: "desc" }, { createdAt: "desc" }] as const;

/** When a document falls due and what is unpaid of it, by sale or purchase id. */
function dueAndOpen(account: DebtAccount) {
  const open = openDocuments([account]);
  const due = new Map(account.debits.map((d) => [d.id, d.due]));
  return (id: string) => ({ due: due.get(id) ?? null, open: open.get(id) ?? null });
}

export async function getCustomerDetail(customerId: string) {
  const [[customer], sales, payments, netSales] = await Promise.all([
    loadCustomerAccounts({ id: customerId }),
    prisma.sale.findMany({
      where: { customerId },
      orderBy: [...NEWEST_FIRST],
      include: { paymentAccount: true },
    }),
    prisma.payment.findMany({
      where: { customerId },
      orderBy: [...NEWEST_FIRST],
      include: { account: true },
    }),
    listNetSales({}, { customerId }),
  ]);
  if (!customer) return null;
  const status = dueAndOpen(customer);
  const sold = [...soldByProduct(netSales)].map(
    ([id, t]) => [id, { quantity: t.quantity, amount: cents(t.revenue) }] as const
  );
  return {
    customer,
    receivable: balanceOf(customer),
    sales: sales.map((s) => ({
      ...s,
      total: Number(s.totalAmount) + Number(s.ppnAmount),
      ...status(s.id),
    })),
    payments,
    productSummary: await nameProducts(new Map(sold)),
  };
}

export async function getSupplierDetail(supplierId: string) {
  const [[supplier], purchases, payments, bought] = await Promise.all([
    loadSupplierAccounts({ id: supplierId }),
    prisma.purchase.findMany({
      where: { supplierId },
      orderBy: [...NEWEST_FIRST],
      include: { paymentAccount: true },
    }),
    prisma.payment.findMany({
      where: { supplierId },
      orderBy: [...NEWEST_FIRST],
      include: { account: true },
    }),
    prisma.purchaseLine.groupBy({
      by: ["productId"],
      where: { purchase: { supplierId } },
      _sum: { quantity: true, lineTotal: true },
    }),
  ]);
  if (!supplier) return null;
  const status = dueAndOpen(supplier);
  const totals = bought.map(
    ({ productId, _sum }) =>
      [productId, { quantity: Number(_sum.quantity ?? 0), amount: Number(_sum.lineTotal ?? 0) }] as const
  );
  return {
    supplier,
    payable: balanceOf(supplier),
    purchases: purchases.map((p) => ({ ...p, ...status(p.id) })),
    payments,
    productSummary: await nameProducts(new Map(totals)),
  };
}
