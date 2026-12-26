import { prisma } from "@/lib/prisma";
import { PaymentType } from "@/generated/prisma";

const AR_ACCOUNT_CODE = "1100";
const AP_ACCOUNT_CODE = "2000";

const DAY = 86_400_000;

export type Aging = { b0_30: number; b31_60: number; b61_90: number; b90: number; total: number };

// Age a set of open "debit" items (opening balance + credit invoices) after
// applying `credits` (payments/returns) oldest-first, into standard buckets.
export function computeAging(debits: { due: Date | null; amount: number }[], credits: number): Aging {
  const now = Date.now();
  const sorted = [...debits].sort((a, b) => {
    const da = a.due ? a.due.getTime() : 0;
    const db = b.due ? b.due.getTime() : 0;
    return da - db;
  });
  let remainingCredit = credits;
  const out: Aging = { b0_30: 0, b31_60: 0, b61_90: 0, b90: 0, total: 0 };
  for (const d of sorted) {
    const applied = Math.min(d.amount, remainingCredit);
    remainingCredit -= applied;
    const open = Math.round((d.amount - applied) * 100) / 100;
    if (open <= 0) continue;
    const daysPastDue = d.due ? Math.floor((now - d.due.getTime()) / DAY) : 0;
    if (daysPastDue <= 30) out.b0_30 += open;
    else if (daysPastDue <= 60) out.b31_60 += open;
    else if (daysPastDue <= 90) out.b61_90 += open;
    else out.b90 += open;
    out.total += open;
  }
  return out;
}

// An applied volume rebate reduces a customer's receivable just like a payment
// or an AR-settled return: applying it posts Dr Sales Rebate / Cr AR, and the
// rebate joins the customer's "credits" pool used by every AR view below.
// Returns customerId → total applied rebate amount (empty until any is applied).
async function appliedRebateCreditsByCustomer(): Promise<Map<string, number>> {
  const rows = await prisma.customerRebate.groupBy({
    by: ["customerId"],
    where: { status: "APPLIED" },
    _sum: { amount: true },
  });
  const m = new Map<string, number>();
  for (const r of rows) m.set(r.customerId, Number(r._sum.amount ?? 0));
  return m;
}

// Receivable = opening balance + credit sales (billed to Piutang Dagang)
// minus payments received. A giro/cek payment that later bounces is excluded
// (its receipt is reversed) so the receivable reopens.
export async function getCustomerReceivable(customerId: string) {
  const [customer, creditSales, receipts, returns, rebates] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId }, select: { openingBalance: true } }),
    prisma.sale.aggregate({
      where: { customerId, paymentAccount: { code: AR_ACCOUNT_CODE } },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    prisma.payment.aggregate({
      where: { customerId, type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
      _sum: { amount: true },
    }),
    prisma.salesReturn.aggregate({
      where: { customerId, settledToAR: true },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    prisma.customerRebate.aggregate({
      where: { customerId, status: "APPLIED" },
      _sum: { amount: true },
    }),
  ]);
  return (
    Number(customer?.openingBalance ?? 0) +
    Number(creditSales._sum.totalAmount ?? 0) +
    Number(creditSales._sum.ppnAmount ?? 0) -
    Number(receipts._sum.amount ?? 0) -
    Number(returns._sum.totalAmount ?? 0) -
    Number(returns._sum.ppnAmount ?? 0) -
    Number(rebates._sum.amount ?? 0)
  );
}

export async function getSupplierPayable(supplierId: string) {
  const [supplier, creditPurchases, paymentsMade] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId }, select: { openingBalance: true } }),
    prisma.purchase.aggregate({
      where: { supplierId, paymentAccount: { code: AP_ACCOUNT_CODE } },
      _sum: { totalAmount: true },
    }),
    prisma.payment.aggregate({
      where: { supplierId, type: PaymentType.SUPPLIER_PAYMENT },
      _sum: { amount: true },
    }),
  ]);
  return (
    Number(supplier?.openingBalance ?? 0) +
    Number(creditPurchases._sum.totalAmount ?? 0) -
    Number(paymentsMade._sum.amount ?? 0)
  );
}

// Customers/suppliers that have at least one credit transaction past its due date.
export async function getOverdueCustomerIds() {
  const rows = await prisma.sale.findMany({
    where: { dueDate: { lt: new Date() }, paymentAccount: { code: AR_ACCOUNT_CODE } },
    select: { customerId: true },
    distinct: ["customerId"],
  });
  return new Set(rows.map((r) => r.customerId));
}

export async function getOverdueSupplierIds() {
  const rows = await prisma.purchase.findMany({
    where: { dueDate: { lt: new Date() }, paymentAccount: { code: AP_ACCOUNT_CODE } },
    select: { supplierId: true },
    distinct: ["supplierId"],
  });
  return new Set(rows.map((r) => r.supplierId));
}

export async function listCustomersWithReceivables() {
  const customers = await prisma.customer.findMany({ orderBy: { name: "asc" } });
  return Promise.all(
    customers.map(async (c) => ({ ...c, receivable: await getCustomerReceivable(c.id) }))
  );
}

export async function listSuppliersWithPayables() {
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
  return Promise.all(
    suppliers.map(async (s) => ({ ...s, payable: await getSupplierPayable(s.id) }))
  );
}

// AR aging for every customer (0–30 / 31–60 / 61–90 / 90+), computed in one pass.
export async function listCustomerAging() {
  const [customers, sales, receipts, returns, rebateCredits] = await Promise.all([
    prisma.customer.findMany({
      // Group by region: province, then city, then name. Customers with no
      // region set sort last.
      orderBy: [
        { province: { sort: "asc", nulls: "last" } },
        { city: { sort: "asc", nulls: "last" } },
        { name: "asc" },
      ],
      select: { id: true, name: true, phone: true, province: true, city: true, openingBalance: true },
    }),
    prisma.sale.findMany({
      where: { paymentAccount: { code: AR_ACCOUNT_CODE } },
      select: { customerId: true, date: true, dueDate: true, totalAmount: true, ppnAmount: true },
    }),
    prisma.payment.groupBy({
      by: ["customerId"],
      where: { type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
      _sum: { amount: true },
    }),
    prisma.salesReturn.groupBy({
      by: ["customerId"],
      where: { settledToAR: true },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    appliedRebateCreditsByCustomer(),
  ]);

  const salesByCust = new Map<string, { due: Date | null; amount: number }[]>();
  for (const s of sales) {
    const arr = salesByCust.get(s.customerId) ?? [];
    arr.push({ due: s.dueDate ?? s.date, amount: Number(s.totalAmount) + Number(s.ppnAmount) });
    salesByCust.set(s.customerId, arr);
  }
  const creditByCust = new Map<string, number>();
  for (const r of receipts) creditByCust.set(r.customerId!, Number(r._sum.amount ?? 0));
  for (const r of returns)
    creditByCust.set(r.customerId, (creditByCust.get(r.customerId) ?? 0) + Number(r._sum.totalAmount ?? 0) + Number(r._sum.ppnAmount ?? 0));
  for (const [cid, amt] of rebateCredits)
    creditByCust.set(cid, (creditByCust.get(cid) ?? 0) + amt);

  return customers.map((c) => {
    const debits = salesByCust.get(c.id) ?? [];
    const opening = Number(c.openingBalance);
    if (opening > 0) debits.push({ due: null, amount: opening });
    const aging = computeAging(debits, creditByCust.get(c.id) ?? 0);
    return { id: c.id, name: c.name, phone: c.phone, province: c.province, city: c.city, ...aging };
  });
}

export type CollectionTarget = {
  id: string;
  name: string;
  phone: string | null;
  pastDue: number; // open amount whose due date has passed
  notYetDue: number; // open amount not yet due
  total: number; // pastDue + notYetDue
  oldestDueDate: Date | null; // earliest past-due invoice date
  daysOverdue: number; // against the oldest past-due invoice
};

// Customers with money PAST its due date, for the collection (penagihan) queue.
// Reuses the same open-item engine as the aging report, but tracks actual
// days-past-due (not just 30-day buckets) and the oldest overdue invoice.
export async function listCollectionTargets(): Promise<CollectionTarget[]> {
  const [customers, sales, receipts, returns, rebateCredits] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, openingBalance: true },
    }),
    prisma.sale.findMany({
      where: { paymentAccount: { code: AR_ACCOUNT_CODE } },
      select: { customerId: true, date: true, dueDate: true, totalAmount: true, ppnAmount: true },
    }),
    prisma.payment.groupBy({
      by: ["customerId"],
      where: { type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
      _sum: { amount: true },
    }),
    prisma.salesReturn.groupBy({
      by: ["customerId"],
      where: { settledToAR: true },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    appliedRebateCreditsByCustomer(),
  ]);

  const salesByCust = new Map<string, { due: Date | null; amount: number }[]>();
  for (const s of sales) {
    const arr = salesByCust.get(s.customerId) ?? [];
    arr.push({ due: s.dueDate ?? s.date, amount: Number(s.totalAmount) + Number(s.ppnAmount) });
    salesByCust.set(s.customerId, arr);
  }
  const creditByCust = new Map<string, number>();
  for (const r of receipts) creditByCust.set(r.customerId!, Number(r._sum.amount ?? 0));
  for (const r of returns)
    creditByCust.set(r.customerId, (creditByCust.get(r.customerId) ?? 0) + Number(r._sum.totalAmount ?? 0) + Number(r._sum.ppnAmount ?? 0));
  for (const [cid, amt] of rebateCredits)
    creditByCust.set(cid, (creditByCust.get(cid) ?? 0) + amt);

  const now = Date.now();
  const out: CollectionTarget[] = [];
  for (const c of customers) {
    const debits = (salesByCust.get(c.id) ?? []).slice();
    const opening = Number(c.openingBalance);
    if (opening > 0) debits.push({ due: null, amount: opening });
    // Apply credits oldest-first, exactly like computeAging.
    const sorted = debits.sort((a, b) => {
      const da = a.due ? a.due.getTime() : 0;
      const db = b.due ? b.due.getTime() : 0;
      return da - db;
    });
    let remainingCredit = creditByCust.get(c.id) ?? 0;
    let pastDue = 0;
    let notYetDue = 0;
    let oldestDueDate: Date | null = null;
    for (const d of sorted) {
      const applied = Math.min(d.amount, remainingCredit);
      remainingCredit -= applied;
      const open = Math.round((d.amount - applied) * 100) / 100;
      if (open <= 0) continue;
      const isPastDue = d.due ? d.due.getTime() < now : true; // opening balance counts as due
      if (isPastDue) {
        pastDue += open;
        const due = d.due ?? new Date(0);
        if (!oldestDueDate || due.getTime() < oldestDueDate.getTime()) oldestDueDate = due;
      } else {
        notYetDue += open;
      }
    }
    pastDue = Math.round(pastDue * 100) / 100;
    notYetDue = Math.round(notYetDue * 100) / 100;
    if (pastDue <= 0) continue;
    const daysOverdue = oldestDueDate
      ? Math.floor((now - oldestDueDate.getTime()) / DAY)
      : 0;
    out.push({
      id: c.id,
      name: c.name,
      phone: c.phone,
      pastDue,
      notYetDue,
      total: Math.round((pastDue + notYetDue) * 100) / 100,
      oldestDueDate,
      daysOverdue,
    });
  }
  // Most overdue first.
  return out.sort((a, b) => b.daysOverdue - a.daysOverdue);
}

export type CustomerArSummary = {
  id: string;
  name: string;
  phone: string | null;
  receivable: number; // total outstanding (past due + not yet due)
  pastDue: number; // open amount whose due date has already passed
  dueSoon: number; // open amount due within the next 7 days (not yet past due)
  oldestDueDate: Date | null;
  nearestDueDate: Date | null; // earliest due date among open invoices (the nearest deadline)
  daysOverdue: number;
};

// AR summary for EVERY customer (not just overdue), for the communication hub.
// Same open-item engine as listCollectionTargets, without the past-due filter.
export async function listCustomerArSummary(): Promise<CustomerArSummary[]> {
  const [customers, sales, receipts, returns, rebateCredits] = await Promise.all([
    prisma.customer.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, openingBalance: true },
    }),
    prisma.sale.findMany({
      where: { paymentAccount: { code: AR_ACCOUNT_CODE } },
      select: { customerId: true, date: true, dueDate: true, totalAmount: true, ppnAmount: true },
    }),
    prisma.payment.groupBy({
      by: ["customerId"],
      where: { type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
      _sum: { amount: true },
    }),
    prisma.salesReturn.groupBy({
      by: ["customerId"],
      where: { settledToAR: true },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
    appliedRebateCreditsByCustomer(),
  ]);

  const salesByCust = new Map<string, { due: Date | null; amount: number }[]>();
  for (const s of sales) {
    const arr = salesByCust.get(s.customerId) ?? [];
    arr.push({ due: s.dueDate ?? s.date, amount: Number(s.totalAmount) + Number(s.ppnAmount) });
    salesByCust.set(s.customerId, arr);
  }
  const creditByCust = new Map<string, number>();
  for (const r of receipts) creditByCust.set(r.customerId!, Number(r._sum.amount ?? 0));
  for (const r of returns)
    creditByCust.set(r.customerId, (creditByCust.get(r.customerId) ?? 0) + Number(r._sum.totalAmount ?? 0) + Number(r._sum.ppnAmount ?? 0));
  for (const [cid, amt] of rebateCredits)
    creditByCust.set(cid, (creditByCust.get(cid) ?? 0) + amt);

  const now = Date.now();
  return customers.map((c) => {
    const debits = (salesByCust.get(c.id) ?? []).slice();
    const opening = Number(c.openingBalance);
    if (opening > 0) debits.push({ due: null, amount: opening });
    const sorted = debits.sort((a, b) => {
      const da = a.due ? a.due.getTime() : 0;
      const db = b.due ? b.due.getTime() : 0;
      return da - db;
    });
    let remainingCredit = creditByCust.get(c.id) ?? 0;
    let pastDue = 0;
    let dueSoon = 0;
    let receivable = 0;
    let oldestDueDate: Date | null = null;
    let nearestDueDate: Date | null = null;
    const soonCutoff = now + 7 * DAY;
    for (const d of sorted) {
      const applied = Math.min(d.amount, remainingCredit);
      remainingCredit -= applied;
      const open = Math.round((d.amount - applied) * 100) / 100;
      if (open <= 0) continue;
      receivable += open;
      // Track the earliest real due date among still-open invoices (the nearest deadline).
      if (d.due && (!nearestDueDate || d.due.getTime() < nearestDueDate.getTime())) nearestDueDate = d.due;
      const isPastDue = d.due ? d.due.getTime() < now : true;
      if (isPastDue) {
        pastDue += open;
        const due = d.due ?? new Date(0);
        if (!oldestDueDate || due.getTime() < oldestDueDate.getTime()) oldestDueDate = due;
      } else if (d.due && d.due.getTime() <= soonCutoff) {
        // Not yet past due, but falls due within the next 7 days.
        dueSoon += open;
      }
    }
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      receivable: Math.round(receivable * 100) / 100,
      pastDue: Math.round(pastDue * 100) / 100,
      dueSoon: Math.round(dueSoon * 100) / 100,
      oldestDueDate,
      nearestDueDate,
      daysOverdue: oldestDueDate ? Math.floor((now - oldestDueDate.getTime()) / DAY) : 0,
    };
  });
}

// AR summary limited to the toko assigned to one salesman (their coverage).
export async function listSalesmanTokoAr(salesmanId: string): Promise<CustomerArSummary[]> {
  const mine = await prisma.customer.findMany({
    where: { salesmanId },
    select: { id: true },
  });
  const ids = new Set(mine.map((c) => c.id));
  const all = await listCustomerArSummary();
  return all.filter((r) => ids.has(r.id));
}

export async function listSupplierAging() {
  const [suppliers, purchases, payments] = await Promise.all([
    prisma.supplier.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, openingBalance: true },
    }),
    prisma.purchase.findMany({
      where: { paymentAccount: { code: AP_ACCOUNT_CODE } },
      select: { supplierId: true, date: true, dueDate: true, totalAmount: true },
    }),
    prisma.payment.groupBy({
      by: ["supplierId"],
      where: { type: PaymentType.SUPPLIER_PAYMENT },
      _sum: { amount: true },
    }),
  ]);

  const byS = new Map<string, { due: Date | null; amount: number }[]>();
  for (const p of purchases) {
    const arr = byS.get(p.supplierId) ?? [];
    arr.push({ due: p.dueDate ?? p.date, amount: Number(p.totalAmount) });
    byS.set(p.supplierId, arr);
  }
  const creditByS = new Map<string, number>();
  for (const p of payments) creditByS.set(p.supplierId!, Number(p._sum.amount ?? 0));

  return suppliers.map((s) => {
    const debits = byS.get(s.id) ?? [];
    const opening = Number(s.openingBalance);
    if (opening > 0) debits.push({ due: null, amount: opening });
    const aging = computeAging(debits, creditByS.get(s.id) ?? 0);
    return { id: s.id, name: s.name, phone: s.phone, ...aging };
  });
}

export type LedgerEntry = {
  date: Date;
  description: string;
  ref: string | null;
  debit: number;
  credit: number;
  balance: number;
  href: string | null;
};

// Kartu Piutang — a running-balance account statement for one customer.
export async function getCustomerLedger(customerId: string) {
  const [customer, sales, payments, returns, rebates] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId } }),
    prisma.sale.findMany({
      where: { customerId, paymentAccount: { code: AR_ACCOUNT_CODE } },
      orderBy: { date: "asc" },
    }),
    prisma.payment.findMany({
      where: { customerId, type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
      orderBy: { date: "asc" },
    }),
    prisma.salesReturn.findMany({
      where: { customerId, settledToAR: true },
      orderBy: { date: "asc" },
    }),
    prisma.customerRebate.findMany({
      where: { customerId, status: "APPLIED" },
      orderBy: { appliedAt: "asc" },
    }),
  ]);

  const raw: Omit<LedgerEntry, "balance">[] = [];
  if (customer && Number(customer.openingBalance) > 0) {
    raw.push({
      date: new Date(0),
      description: "Saldo Awal",
      ref: null,
      debit: Number(customer.openingBalance),
      credit: 0,
      href: null,
    });
  }
  for (const s of sales)
    raw.push({ date: s.date, description: "Penjualan", ref: s.reference || s.id.slice(0, 8).toUpperCase(), debit: Number(s.totalAmount) + Number(s.ppnAmount), credit: 0, href: `/sales/${s.id}/invoice` });
  for (const p of payments)
    raw.push({ date: p.date, description: `Pembayaran (${p.method.toLowerCase()})`, ref: p.reference ?? p.instrumentNumber, debit: 0, credit: Number(p.amount), href: null });
  for (const r of returns)
    raw.push({ date: r.date, description: "Retur / Nota Kredit", ref: r.number, debit: 0, credit: Number(r.totalAmount) + Number(r.ppnAmount), href: `/returns/${r.id}` });
  for (const rb of rebates)
    raw.push({ date: rb.appliedAt ?? rb.updatedAt, description: `Rabat Volume ${rb.year} Q${rb.quarter}`, ref: null, debit: 0, credit: Number(rb.amount), href: null });

  raw.sort((a, b) => a.date.getTime() - b.date.getTime());
  let balance = 0;
  const entries: LedgerEntry[] = raw.map((e) => {
    balance = Math.round((balance + e.debit - e.credit) * 100) / 100;
    return { ...e, balance };
  });
  return { customer, entries, balance };
}

// Kartu Hutang — running-balance account statement for one supplier.
export async function getSupplierLedger(supplierId: string) {
  const [supplier, purchases, payments] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId } }),
    prisma.purchase.findMany({
      where: { supplierId, paymentAccount: { code: AP_ACCOUNT_CODE } },
      orderBy: { date: "asc" },
    }),
    prisma.payment.findMany({
      where: { supplierId, type: PaymentType.SUPPLIER_PAYMENT },
      orderBy: { date: "asc" },
    }),
  ]);

  const raw: Omit<LedgerEntry, "balance">[] = [];
  if (supplier && Number(supplier.openingBalance) > 0) {
    raw.push({ date: new Date(0), description: "Saldo Awal", ref: null, debit: 0, credit: Number(supplier.openingBalance), href: null });
  }
  for (const p of purchases)
    raw.push({ date: p.date, description: "Pembelian", ref: p.reference, debit: 0, credit: Number(p.totalAmount), href: `/purchases/${p.id}` });
  for (const p of payments)
    raw.push({ date: p.date, description: `Pembayaran (${p.method.toLowerCase()})`, ref: p.reference ?? p.instrumentNumber, debit: Number(p.amount), credit: 0, href: null });

  raw.sort((a, b) => a.date.getTime() - b.date.getTime());
  let balance = 0;
  const entries: LedgerEntry[] = raw.map((e) => {
    balance = Math.round((balance + e.credit - e.debit) * 100) / 100;
    return { ...e, balance };
  });
  return { supplier, entries, balance };
}

export async function getCustomerDetail(customerId: string) {
  const [customer, receivable, sales, payments, productGroups] = await Promise.all([
    prisma.customer.findUnique({ where: { id: customerId } }),
    getCustomerReceivable(customerId),
    prisma.sale.findMany({
      where: { customerId },
      orderBy: { date: "desc" },
      include: { paymentAccount: true },
    }),
    prisma.payment.findMany({
      where: { customerId },
      orderBy: { date: "desc" },
      include: { account: true },
    }),
    prisma.saleLine.groupBy({
      by: ["productId"],
      where: { sale: { customerId } },
      _sum: { quantity: true, lineTotal: true },
    }),
  ]);

  const products = await prisma.product.findMany({
    where: { id: { in: productGroups.map((g) => g.productId) } },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  const productSummary = productGroups
    .map((g) => ({
      sku: productById.get(g.productId)?.sku ?? "?",
      name: productById.get(g.productId)?.name ?? "?",
      quantity: Number(g._sum.quantity ?? 0),
      total: Number(g._sum.lineTotal ?? 0),
    }))
    .sort((a, b) => b.total - a.total);

  return { customer, receivable, sales, payments, productSummary };
}

export async function getSupplierDetail(supplierId: string) {
  const [supplier, payable, purchases, payments, productGroups] = await Promise.all([
    prisma.supplier.findUnique({ where: { id: supplierId } }),
    getSupplierPayable(supplierId),
    prisma.purchase.findMany({
      where: { supplierId },
      orderBy: { date: "desc" },
      include: { paymentAccount: true },
    }),
    prisma.payment.findMany({
      where: { supplierId },
      orderBy: { date: "desc" },
      include: { account: true },
    }),
    prisma.purchaseLine.groupBy({
      by: ["productId"],
      where: { purchase: { supplierId } },
      _sum: { quantity: true, lineTotal: true },
    }),
  ]);

  const products = await prisma.product.findMany({
    where: { id: { in: productGroups.map((g) => g.productId) } },
  });
  const productById = new Map(products.map((p) => [p.id, p]));

  const productSummary = productGroups
    .map((g) => ({
      sku: productById.get(g.productId)?.sku ?? "?",
      name: productById.get(g.productId)?.name ?? "?",
      quantity: Number(g._sum.quantity ?? 0),
      total: Number(g._sum.lineTotal ?? 0),
    }))
    .sort((a, b) => b.total - a.total);

  return { supplier, payable, purchases, payments, productSummary };
}
