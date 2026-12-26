import { prisma } from "@/lib/prisma";
import { Prisma, SaleStatus } from "@/generated/prisma";
import { addDays, dayDiff, monthToDate, startOfDay } from "@/lib/dashboard-math";
import { sellableUnits, STOCK_SELECT } from "@/lib/stock";
import { getReceivables, overdueByCustomer } from "@/server/services/dashboard.service";
import { listNetSales, soldByProduct } from "@/server/services/net-sales.service";
import { listMyOrders } from "@/server/services/orders.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

const QUIET_AFTER_DAYS = 30;
const CHART_MONTHS = 6;

/** Everything one salesman needs to plan the day. Never includes cost or margin. */
export async function getSalesmanDashboard(userId: string, now = new Date()) {
  const chartStart = new Date(now.getFullYear(), now.getMonth() - (CHART_MONTHS - 1), 1);
  const since90 = startOfDay(addDays(now, -90));
  const mtd = monthToDate(now);
  const me = await getSalesmanForUser(userId);

  // A wide net in the database; which salesman a sale counts for is decided below.
  const maybeMine: Prisma.SaleWhereInput = {
    OR: [
      { createdById: userId },
      ...(me ? [{ salesmanId: me.id }, { customer: { salesmanId: me.id } }] : []),
    ],
  };
  const [sales, openOrders, recentOrders, toko] = await Promise.all([
    listNetSales({ start: chartStart }, maybeMine),
    prisma.sale.findMany({
      where: {
        createdById: userId,
        OR: [
          { status: { in: [SaleStatus.PENDING, SaleStatus.APPROVED] } },
          { status: SaleStatus.DELIVERED, deliveredAt: { gte: mtd.start } },
        ],
      },
      select: { status: true, totalAmount: true, ppnAmount: true },
    }),
    listMyOrders(userId, 5),
    me
      ? prisma.customer.findMany({
          where: { salesmanId: me.id, isActive: true },
          select: {
            id: true,
            name: true,
            sales: {
              where: { status: { not: SaleStatus.REJECTED } },
              orderBy: { date: "desc" },
              take: 1,
              select: { date: true },
            },
          },
        })
      : [],
  ]);

  const mine = sales.filter((s) =>
    me ? s.salesmanId === me.id : s.salesmanId === null && s.createdById === userId
  );
  const soldBetween = (from: Date, to: Date) =>
    mine.filter((s) => s.date >= from && s.date <= to).reduce((t, s) => t + s.revenue, 0);

  const monthly = Array.from({ length: CHART_MONTHS }, (_, i) => {
    const month = new Date(chartStart.getFullYear(), chartStart.getMonth() + i, 1);
    const next = new Date(month.getFullYear(), month.getMonth() + 1, 1);
    return { month, amount: soldBetween(month, new Date(next.getTime() - 1)) };
  });

  const invoiceTotal = (o: { totalAmount: Prisma.Decimal; ppnAmount: Prisma.Decimal }) =>
    Number(o.totalAmount) + Number(o.ppnAmount);
  const stage = (status: SaleStatus) => {
    const rows = openOrders.filter((o) => o.status === status);
    return { count: rows.length, amount: rows.reduce((t, o) => t + invoiceTotal(o), 0) };
  };

  const overdue = me
    ? overdueByCustomer((await getReceivables(now)).invoices.filter((i) => i.salesmanId === me.id))
    : [];

  const quiet = toko
    .map((c) => ({
      id: c.id,
      name: c.name,
      daysSince: c.sales[0] ? dayDiff(c.sales[0].date, now) : null,
    }))
    .filter((c) => c.daysSince === null || c.daysSince > QUIET_AFTER_DAYS)
    // Lapsed buyers before toko that never ordered; the longest gap first.
    .sort((a, b) => (b.daysSince ?? -1) - (a.daysSince ?? -1));

  const best = [...soldByProduct(mine.filter((s) => s.date >= since90))]
    .map(([id, t]) => ({ id, units: t.quantity }))
    .filter((p) => p.units > 0)
    .sort((a, b) => b.units - a.units)
    .slice(0, 5);
  const products = await prisma.product.findMany({
    where: { id: { in: best.map((p) => p.id) } },
    select: { id: true, name: true, ...STOCK_SELECT },
  });
  const bestSellers = best.flatMap(({ id, units }) => {
    const p = products.find((x) => x.id === id);
    return p ? [{ id, units, name: p.name, available: sellableUnits(p) }] : [];
  });

  return {
    linked: me !== null,
    target: me ? Number(me.monthlyTarget) : 0,
    salesThisMonth: soldBetween(mtd.start, mtd.end),
    salesSameDaysLastMonth: soldBetween(mtd.prevStart, mtd.prevEnd),
    monthly,
    pipeline: {
      pending: stage(SaleStatus.PENDING),
      approved: stage(SaleStatus.APPROVED),
      delivered: stage(SaleStatus.DELIVERED),
    },
    recentOrders: recentOrders.map((o) => ({
      id: o.id,
      status: o.status,
      amount: invoiceTotal(o),
      createdAt: o.createdAt,
      customer: o.customer.name,
      reason: o.rejectReason,
    })),
    tokoCount: toko.length,
    overdue,
    quiet,
    bestSellers,
  };
}
