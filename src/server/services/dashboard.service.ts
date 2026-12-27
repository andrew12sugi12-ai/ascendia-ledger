import { prisma } from "@/lib/prisma";
import {
  AccountType,
  GiroStatus,
  LoanInstallmentStatus,
  LoanStatus,
  PaymentType,
  SaleStatus,
} from "@/generated/prisma";
import { getAccountBalance, listCashBankAccounts } from "@/server/services/accounts.service";
import { getIncomeStatement } from "@/server/services/reports.service";
import {
  balanceOf,
  loadCustomerAccounts,
  ledgerDebt,
  loadSupplierAccounts,
  openItems,
} from "@/server/services/balances.service";
import { listNetSales, unitsUsed } from "@/server/services/net-sales.service";
import { POSTED } from "@/server/sale-status";
import { addDays, dayDiff, endOfDay, startOfDay } from "@/lib/dashboard-math";

// ── Profit ──────────────────────────────────────────────────────────────────

// Gain on disposal and other income. They count towards profit but are not
// sales, so they must not inflate a figure labelled "Sales".
const NON_SALES_INCOME = ["4910", "4920"];

/** What was sold, what it cost, and what is left, for one period. */
export async function getProfit(start: Date, end: Date) {
  const is = await getIncomeStatement(start, end);
  const other = is.revenueRows
    .filter((r) => NON_SALES_INCOME.includes(r.code))
    .reduce((s, r) => s + r.amount, 0);
  return {
    sales: is.revenue - other,
    goods: is.cogs,
    costs: is.operatingExpenses,
    other,
    net: is.netIncome,
  };
}

/** Sales and net profit per month, from the books. */
export async function getMonthlyPnl(months: number, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
  const lines = await prisma.journalLine.findMany({
    where: {
      journalEntry: { date: { gte: start, lte: endOfDay(now) } },
      account: { type: { in: [AccountType.INCOME, AccountType.EXPENSE] } },
    },
    select: {
      debit: true,
      credit: true,
      account: { select: { type: true, code: true } },
      journalEntry: { select: { date: true } },
    },
  });

  const rows = Array.from({ length: months }, (_, i) => ({
    month: new Date(start.getFullYear(), start.getMonth() + i, 1),
    sales: 0,
    net: 0,
  }));
  for (const l of lines) {
    const d = l.journalEntry.date;
    const i = (d.getFullYear() - start.getFullYear()) * 12 + d.getMonth() - start.getMonth();
    const row = rows[i];
    if (!row) continue;
    const amount = Number(l.credit) - Number(l.debit);
    if (l.account.type === AccountType.INCOME && !NON_SALES_INCOME.includes(l.account.code))
      row.sales += amount;
    row.net += amount;
  }
  return rows;
}

// ── Cash ────────────────────────────────────────────────────────────────────

export async function getCashAccounts() {
  const accounts = await listCashBankAccounts();
  return Promise.all(
    accounts.map(async (a) => {
      const { totalDebit, totalCredit } = await getAccountBalance(a.id);
      return {
        id: a.id,
        code: a.code,
        name: a.name,
        balance: Math.round((totalDebit - totalCredit) * 100) / 100,
      };
    })
  );
}

// ── Receivables & payables ──────────────────────────────────────────────────

/**
 * Days until an item falls due; negative = late. An opening balance was owed
 * before this system was set up: it is late, but nobody knows since when.
 */
const daysUntilDue = (due: Date | null, now: Date) => (due ? dayDiff(now, due) : -1);

const total = (balances: number[]) =>
  Math.round(balances.reduce((s, b) => s + b, 0) * 100) / 100;

/** Every customer invoice that is not fully paid, the latest first. */
export async function getReceivables(now = new Date()) {
  const customers = await loadCustomerAccounts();
  const invoices = customers.flatMap((c) =>
    openItems(c).map((d) => ({
      /** Null for a customer's opening balance, which has no nota behind it. */
      saleId: d.id,
      ref: d.ref,
      customerId: c.id,
      customer: c.name,
      salesmanId: c.salesmanId,
      due: d.due,
      open: d.open,
      days: daysUntilDue(d.due, now),
    }))
  );
  return {
    invoices: invoices.sort((a, b) => a.days - b.days),
    // Less what was paid too much, so that it can be compared with account 1100.
    subledgerTotal: total(customers.map(balanceOf)),
  };
}

export type OpenInvoice = Awaited<ReturnType<typeof getReceivables>>["invoices"][number];

/**
 * Overdue invoices rolled up per customer, largest amount first. `daysLate` is
 * null when all that is late is an opening balance.
 */
export function overdueByCustomer(invoices: OpenInvoice[]) {
  const map = new Map<
    string,
    { id: string; name: string; amount: number; daysLate: number | null }
  >();
  for (const i of invoices) {
    if (i.days >= 0) continue;
    const row = map.get(i.customerId) ?? {
      id: i.customerId,
      name: i.customer,
      amount: 0,
      daysLate: null,
    };
    row.amount += i.open;
    if (i.due) row.daysLate = Math.max(row.daysLate ?? 0, -i.days);
    map.set(i.customerId, row);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount);
}

/** Every supplier bill that is not fully paid, the latest first. */
export async function getPayables(now = new Date()) {
  const suppliers = await loadSupplierAccounts();
  const bills = suppliers.flatMap((s) =>
    openItems(s).map((d) => ({
      id: d.id ?? s.id,
      href: d.id ? `/purchases/${d.id}` : `/suppliers/${s.id}`,
      name: s.name,
      due: d.due,
      open: d.open,
      days: daysUntilDue(d.due, now),
    }))
  );
  return {
    bills: bills.sort((a, b) => a.days - b.days),
    subledgerTotal: ledgerDebt(suppliers),
  };
}

/** Giro/cek received but not yet cleared by the bank. */
export async function getPendingGiros(now = new Date()) {
  const rows = await prisma.payment.findMany({
    where: { type: PaymentType.CUSTOMER_RECEIPT, giroStatus: GiroStatus.PENDING },
    orderBy: { dueDate: "asc" },
    select: { id: true, amount: true, dueDate: true, date: true },
  });
  return rows.map((p) => ({
    id: p.id,
    amount: Number(p.amount),
    days: dayDiff(now, p.dueDate ?? p.date),
  }));
}

/** Unpaid loan installments due within `withinDays`, including any already late. */
export async function getLoanInstallmentsDue(withinDays: number, now = new Date()) {
  const rows = await prisma.loanInstallment.findMany({
    where: {
      status: { not: LoanInstallmentStatus.PAID },
      dueDate: { lte: endOfDay(addDays(now, withinDays)) },
      loan: { status: LoanStatus.ACTIVE },
    },
    orderBy: { dueDate: "asc" },
    select: {
      id: true,
      dueDate: true,
      totalDue: true,
      loan: { select: { id: true, lenderName: true } },
    },
  });
  return rows.map((i) => ({
    id: i.id,
    href: `/liabilities/loans/${i.loan.id}`,
    name: i.loan.lenderName,
    open: Number(i.totalDue),
    days: dayDiff(now, i.dueDate),
  }));
}

// ── Who we sell to, and who sells it ────────────────────────────────────────

export async function getSalesDrivers(start: Date, end: Date) {
  const [sales, reps] = await Promise.all([
    listNetSales({ start, end }),
    prisma.salesman.findMany({
      where: { isActive: true },
      select: { id: true, name: true, monthlyTarget: true },
    }),
  ]);

  const byCustomer = new Map<string, { id: string; name: string; amount: number }>();
  const byRep = new Map<string, number>();
  for (const { customer, salesmanId, revenue } of sales) {
    const c = byCustomer.get(customer.id) ?? { ...customer, amount: 0 };
    c.amount += revenue;
    byCustomer.set(customer.id, c);
    if (salesmanId) byRep.set(salesmanId, (byRep.get(salesmanId) ?? 0) + revenue);
  }
  return {
    total: total(sales.map((s) => s.revenue)),
    // Someone who only sent goods back this month did not buy.
    customers: [...byCustomer.values()]
      .filter((c) => c.amount > 0)
      .sort((a, b) => b.amount - a.amount),
    reps: reps
      .map((r) => ({
        id: r.id,
        name: r.name,
        amount: byRep.get(r.id) ?? 0,
        target: Number(r.monthlyTarget),
      }))
      .filter((r) => r.amount > 0 || r.target > 0)
      .sort((a, b) => b.amount - a.amount),
  };
}

// ── Stock movement ──────────────────────────────────────────────────────────

const MOVEMENT_WINDOW = 90;

/**
 * How fast each stock item leaves the warehouse, over the last 90 days: sold
 * directly, sold inside a flat-packed bike, or used up in assembly. Bikes that
 * are only a recipe (no stock of their own) are left out.
 */
export async function getStockMovement(now = new Date()) {
  const start = startOfDay(addDays(now, -MOVEMENT_WINDOW));
  const [products, sales, firstSale] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, OR: [{ components: { none: {} } }, { assembled: true }] },
      select: {
        id: true,
        sku: true,
        name: true,
        quantityOnHand: true,
        reservedQty: true,
        unitCost: true,
        minStock: true,
        createdAt: true,
      },
    }),
    listNetSales({ start }),
    prisma.sale.findFirst({
      where: { status: { in: POSTED } },
      orderBy: { date: "asc" },
      select: { date: true },
    }),
  ]);
  const used = await unitsUsed(sales, { start });

  // With less than 90 days of history, spread usage over the days that exist —
  // but never fewer than 14, or one big order would look like a daily habit.
  const history = firstSale ? dayDiff(firstSale.date, now) + 1 : MOVEMENT_WINDOW;
  const windowDays = Math.min(MOVEMENT_WINDOW, Math.max(14, history));

  return products.map((p) => {
    const onHand = Number(p.quantityOnHand);
    const available = onHand - Number(p.reservedQty);
    const units = Math.max(0, used.get(p.id) ?? 0);
    const perDay = units / windowDays;
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      onHand,
      available,
      units,
      minStock: p.minStock === null ? null : Number(p.minStock),
      value: Math.max(0, onHand) * Number(p.unitCost),
      daysLeft: perDay > 0 ? Math.max(0, Math.floor(available / perDay)) : null,
      ageDays: dayDiff(p.createdAt, now),
    };
  });
}

export type StockItem = Awaited<ReturnType<typeof getStockMovement>>[number];

/**
 * Items people are buying that will run out within `days`, soonest first. With
 * `minimum`, also those below the least that somebody wants to keep.
 */
export function runningOut(items: StockItem[], days = 14, { minimum = false } = {}) {
  const left = (i: StockItem) => i.daysLeft ?? Infinity;
  const tooFew = (i: StockItem) => minimum && i.minStock !== null && i.available < i.minStock;
  return items
    .filter((i) => left(i) <= days || tooFew(i))
    .sort((a, b) => (left(a) === left(b) ? b.units - a.units : left(a) - left(b)));
}

/** Rupiah tied up in stock, split by how quickly it is turning back into money. */
export function stockValueByMovement(items: StockItem[]) {
  const out = { moving: 0, slow: 0, idle: 0, fresh: 0, total: 0, idleItems: [] as StockItem[] };
  for (const i of items) {
    if (i.value <= 0) continue;
    out.total += i.value;
    if (i.units > 0) {
      if ((i.daysLeft ?? 0) > MOVEMENT_WINDOW) out.slow += i.value;
      else out.moving += i.value;
    } else if (i.ageDays >= MOVEMENT_WINDOW) {
      out.idle += i.value;
      out.idleItems.push(i);
    } else {
      out.fresh += i.value; // too new to judge
    }
  }
  out.idleItems.sort((a, b) => b.value - a.value);
  return out;
}

// ── Work waiting for approval ───────────────────────────────────────────────

export async function getApprovalQueue(now = new Date()) {
  const [orders, expenses] = await Promise.all([
    prisma.sale.findMany({
      where: { status: SaleStatus.PENDING },
      select: { totalAmount: true, ppnAmount: true, createdAt: true },
    }),
    prisma.expenseRequest.findMany({
      where: { status: "PENDING" },
      select: { amount: true, createdAt: true },
    }),
  ]);
  const summarise = (rows: { amount: number; createdAt: Date }[]) => ({
    count: rows.length,
    amount: rows.reduce((s, r) => s + r.amount, 0),
    oldestDays: rows.reduce((m, r) => Math.max(m, dayDiff(r.createdAt, now)), 0),
  });
  return {
    orders: summarise(
      orders.map((o) => ({
        amount: Number(o.totalAmount) + Number(o.ppnAmount),
        createdAt: o.createdAt,
      }))
    ),
    expenses: summarise(expenses.map((e) => ({ amount: Number(e.amount), createdAt: e.createdAt }))),
  };
}

// ── Are the books in order? ─────────────────────────────────────────────────

export async function getLedgerChecks() {
  const [totals, control, negativeStock, discrepancies, returnsDiffer] = await Promise.all([
    prisma.journalLine.aggregate({ _sum: { debit: true, credit: true } }),
    prisma.account.findMany({
      where: { code: { in: ["1100", "2000"] } },
      select: { id: true, code: true },
    }),
    prisma.product.count({ where: { isActive: true, quantityOnHand: { lt: 0 } } }),
    prisma.purchase.count({
      where: { receiptDiscrepancy: true, receivedAt: { gte: addDays(new Date(), -30) } },
    }),
    prisma.salesReturn.count({
      where: { receiptDiscrepancy: true, receivedAt: { gte: addDays(new Date(), -30) } },
    }),
  ]);
  const balanceOf = async (code: string) => {
    const account = control.find((a) => a.code === code);
    if (!account) return 0;
    const { totalDebit, totalCredit } = await getAccountBalance(account.id);
    return code === "1100" ? totalDebit - totalCredit : totalCredit - totalDebit;
  };
  const [ar, ap] = await Promise.all([balanceOf("1100"), balanceOf("2000")]);
  return {
    imbalance: Math.round((Number(totals._sum.debit ?? 0) - Number(totals._sum.credit ?? 0)) * 100) / 100,
    ar,
    ap,
    negativeStock,
    discrepancies,
    returnsDiffer,
  };
}
