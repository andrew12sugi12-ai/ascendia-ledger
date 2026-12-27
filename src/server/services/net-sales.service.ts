import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma";
import { POSTED, RETURN_POSTED } from "@/server/sale-status";

// Sales as the books count them: a sale on its own date, and goods that came back
// as a negative row on the date they came back. Every page that adds up sales
// starts here, so none of them can forget the returns.

export type NetSaleLine = {
  productId: string;
  quantity: number;
  /** After the nota discount, before PPN. */
  revenue: number;
  cost: number;
};

export type NetSale = {
  kind: "sale" | "return";
  date: Date;
  customer: { id: string; name: string };
  /** The salesman it counts for, see `creditedSalesman`. */
  salesmanId: string | null;
  createdById: string;
  revenue: number;
  cost: number;
  lines: NetSaleLine[];
};

const CREDIT_FIELDS = {
  salesmanId: true,
  createdById: true,
  customer: { select: { id: true, name: true, salesmanId: true } },
} satisfies Prisma.SaleSelect;

const LINE_FIELDS = {
  select: { productId: true, quantity: true, lineTotal: true, lineCOGS: true },
} as const;

/**
 * Which salesman a sale counts towards: the one named on the sale, otherwise the
 * customer's assigned salesman, otherwise the salesman whose login filed it.
 */
function creditedSalesman(
  sale: {
    salesmanId: string | null;
    createdById: string;
    customer: { salesmanId: string | null };
  },
  salesmanByUser: Map<string, string>
) {
  return sale.salesmanId ?? sale.customer.salesmanId ?? salesmanByUser.get(sale.createdById) ?? null;
}

/** Of a returned line, the part that went back into stock. All of a sold one. */
const goodShare = (l: { quantity: Prisma.Decimal; damagedQty?: Prisma.Decimal }) =>
  l.damagedQty?.greaterThan(0) ? 1 - Number(l.damagedQty.div(l.quantity)) : 1;

export async function listNetSales(
  period: { start?: Date; end?: Date } = {},
  sale: Prisma.SaleWhereInput = {}
): Promise<NetSale[]> {
  const date = { gte: period.start, lte: period.end };
  const [sales, returns, salesmen] = await Promise.all([
    prisma.sale.findMany({
      where: { AND: [sale, { status: { in: POSTED }, date }] },
      select: {
        ...CREDIT_FIELDS,
        date: true,
        totalAmount: true,
        totalCOGS: true,
        lines: LINE_FIELDS,
      },
    }),
    prisma.salesReturn.findMany({
      where: { ...RETURN_POSTED, date, sale },
      select: {
        date: true,
        totalAmount: true,
        totalCOGS: true,
        restock: true,
        lines: { select: { ...LINE_FIELDS.select, damagedQty: true } },
        sale: { select: CREDIT_FIELDS },
      },
    }),
    prisma.salesman.findMany({
      where: { userId: { not: null } },
      select: { id: true, userId: true },
    }),
  ]);
  const salesmanByUser = new Map(salesmen.map((s) => [s.userId as string, s.id]));

  const row = (
    kind: NetSale["kind"],
    of: (typeof sales)[number] | (typeof returns)[number]["sale"],
    amounts: Pick<(typeof sales)[number], "date" | "totalAmount" | "totalCOGS"> & {
      lines: ((typeof sales)[number]["lines"][number] & { damagedQty?: Prisma.Decimal })[];
    },
    costCounts: boolean
  ): NetSale => {
    const sign = kind === "sale" ? 1 : -1;
    const net = Number(amounts.totalAmount);
    const gross = amounts.lines.reduce((s, l) => s + Number(l.lineTotal), 0);
    return {
      kind,
      date: amounts.date,
      customer: { id: of.customer.id, name: of.customer.name },
      salesmanId: creditedSalesman(of, salesmanByUser),
      createdById: of.createdById,
      revenue: sign * net,
      cost: costCounts ? sign * Number(amounts.totalCOGS) : 0,
      lines: amounts.lines.map((l) => ({
        productId: l.productId,
        quantity: sign * Number(l.quantity),
        // Each line carries its share of the discount on the whole nota.
        revenue: gross > 0 ? (sign * Number(l.lineTotal) * net) / gross : 0,
        cost: costCounts ? sign * Number(l.lineCOGS) * goodShare(l) : 0,
      })),
    };
  };

  return [
    ...sales.map((s) => row("sale", s, s, true)),
    // Goods that came back but were thrown away still cost what they cost.
    ...returns.map((r) => row("return", r.sale, r, r.restock)),
  ];
}

/** Units, revenue and cost per product over a set of sales. */
export function soldByProduct(sales: NetSale[]) {
  const totals = new Map<string, Omit<NetSaleLine, "productId">>();
  for (const line of sales.flatMap((s) => s.lines)) {
    const now = totals.get(line.productId) ?? { quantity: 0, revenue: 0, cost: 0 };
    now.quantity += line.quantity;
    now.revenue += line.revenue;
    now.cost += line.cost;
    totals.set(line.productId, now);
  }
  return totals;
}

/**
 * Units of each stock item that left the shelf: sold as they are, sold inside a
 * CKD bike, or built into a bike in the workshop. What came back is taken off.
 */
export async function unitsUsed(sales: NetSale[], period: { start?: Date; end?: Date }) {
  const [recipes, builds] = await Promise.all([
    prisma.productComponent.findMany({
      where: { bike: { assembled: false } },
      select: { bikeId: true, componentId: true, quantity: true },
    }),
    prisma.assemblyOrderLine.groupBy({
      by: ["componentId"],
      where: { assemblyOrder: { date: { gte: period.start, lte: period.end } } },
      _sum: { quantity: true },
    }),
  ]);
  const used = new Map<string, number>();
  const add = (id: string, units: number) => used.set(id, (used.get(id) ?? 0) + units);
  const sold = soldByProduct(sales);
  const ckd = new Set(recipes.map((r) => r.bikeId));
  for (const [id, { quantity }] of sold) if (!ckd.has(id)) add(id, quantity);
  for (const r of recipes) {
    const bikes = sold.get(r.bikeId)?.quantity ?? 0;
    if (bikes !== 0) add(r.componentId, bikes * Number(r.quantity));
  }
  for (const b of builds) add(b.componentId, Number(b._sum.quantity ?? 0));
  return used;
}
