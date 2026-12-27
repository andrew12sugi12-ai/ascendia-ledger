import { prisma } from "@/lib/prisma";
import { dayDiff, monthsCovered } from "@/lib/dashboard-math";
import { productClass } from "@/lib/inventory-scope";
import { isCkd, sellableUnits, STOCK_SELECT } from "@/lib/stock";
import {
  listNetSales,
  soldByProduct,
  unitsUsed,
  type NetSale,
} from "@/server/services/net-sales.service";

const marginPct = (profit: number, revenue: number) => (revenue > 0 ? (profit / revenue) * 100 : 0);

/** Invoices sent, and what they earned after returns. */
function figures(sales: NetSale[]) {
  const revenue = sales.reduce((s, x) => s + x.revenue, 0);
  const grossProfit = revenue - sales.reduce((s, x) => s + x.cost, 0);
  return {
    invoices: sales.filter((s) => s.kind === "sale").length,
    revenue,
    grossProfit,
    marginPct: marginPct(grossProfit, revenue),
  };
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string | null) {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return groups;
}

type Movement = "FAST" | "NORMAL" | "SLOW" | "DEAD";

function movementOf(used: number, daysOfStock: number | null): Movement {
  if (used <= 0 || daysOfStock === null) return "DEAD";
  if (daysOfStock <= 30) return "FAST";
  return daysOfStock > 90 ? "SLOW" : "NORMAL";
}

/** Who sold, who bought, and which products move, over one range of days. */
export async function getAnalytics(start: Date, end: Date) {
  const periodDays = Math.max(1, dayDiff(start, end) + 1);
  const [salesmen, sales] = await Promise.all([
    prisma.salesman.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { customers: true } } },
    }),
    listNetSales({ start, end }),
  ]);

  // ── Salesmen ──
  const bySalesman = groupBy(sales, (s) => s.salesmanId);
  const months = monthsCovered(start, end);
  const salesmanPerformance = salesmen
    .filter((m) => m.isActive || bySalesman.has(m.id))
    .map((m) => {
      const sold = figures(bySalesman.get(m.id) ?? []);
      // The part of the monthly target that belongs to the days looked at.
      const target = Number(m.monthlyTarget) * months;
      return {
        id: m.id,
        name: m.name,
        tokoCount: m._count.customers,
        ...sold,
        target,
        attainmentPct: target > 0 ? (sold.revenue / target) * 100 : null,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  // ── Toko ──
  const topCustomers = [...groupBy(sales, (s) => s.customer.id).values()]
    .map((rows) => ({ ...rows[0].customer, ...figures(rows) }))
    .sort((a, b) => b.revenue - a.revenue);

  // ── Products ──
  const [sold, used, products] = [
    soldByProduct(sales),
    await unitsUsed(sales, { start, end }),
    await prisma.product.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        sku: true,
        name: true,
        isActive: true,
        category: true,
        _count: { select: { usedInBikes: true } },
        ...STOCK_SELECT,
      },
    }),
  ];
  const movement = products
    .map((p) => {
      const { quantity, revenue, cost } = sold.get(p.id) ?? { quantity: 0, revenue: 0, cost: 0 };
      const ckd = isCkd(p);
      // A CKD bike has no stock of its own: what counts is how many can be built.
      const onHand = ckd ? sellableUnits(p) : Number(p.quantityOnHand);
      // A part that goes into bikes is moving too, even if it is never sold loose.
      const out = ckd ? quantity : (used.get(p.id) ?? 0);
      const daysOfStock = out > 0 ? Math.max(0, onHand) / (out / periodDays) : null;
      return {
        id: p.id,
        sku: p.sku,
        name: p.name,
        isActive: p.isActive,
        type: productClass({
          category: p.category,
          components: p.components,
          usedInBikes: { length: p._count.usedInBikes },
        }),
        ckd,
        unitsSold: quantity,
        revenue,
        marginPct: marginPct(revenue - cost, revenue),
        onHand,
        daysOfStock,
        category: movementOf(out, daysOfStock),
      };
    })
    // Leave out a bike's parts (the bike stands for them), and what was not sold and
    // is not lying around either.
    .filter(
      (p) =>
        p.type !== null &&
        (p.unitsSold !== 0 || p.revenue !== 0 || (p.isActive && p.onHand > 0))
    )
    .sort((a, b) => b.revenue - a.revenue);

  return {
    salesmanPerformance,
    /** Sales that count for no salesman, so that the table adds up to the total. */
    noSalesman: figures(bySalesman.get(null) ?? []),
    topCustomers,
    movement,
    totals: {
      ...figures(sales),
      deadStockCount: movement.filter((p) => p.category === "DEAD" && p.onHand > 0).length,
    },
  };
}
