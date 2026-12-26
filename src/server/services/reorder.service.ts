import { prisma } from "@/lib/prisma";
import { DEFAULT_LEAD_DAYS, reorder } from "@/lib/reorder";
import { getStockMovement, type StockItem } from "@/server/services/dashboard.service";

/**
 * What has to be bought (or assembled) again, grouped by the supplier it last
 * came from. A purchase counts as stock once it is recorded, so what is already
 * ordered isn't suggested twice.
 */
export async function getReorderList(movement?: StockItem[]) {
  const items = movement ?? (await getStockMovement());
  const last = await prisma.purchaseLine.findMany({
    where: { productId: { in: items.map((i) => i.id) } },
    orderBy: [{ purchase: { date: "desc" } }, { purchase: { createdAt: "desc" } }],
    distinct: ["productId"],
    select: {
      productId: true,
      unitCost: true,
      purchase: { select: { supplier: { select: { id: true, name: true, leadDays: true } } } },
    },
  });
  const lastOf = new Map(last.map((l) => [l.productId, l]));

  const rows = items.flatMap((item) => {
    const bought = lastOf.get(item.id);
    // A bike we assemble ourselves only has to wait for the workshop.
    const supplier = item.selfMade ? null : (bought?.purchase.supplier ?? null);
    const leadDays = item.selfMade ? 0 : (supplier?.leadDays ?? DEFAULT_LEAD_DAYS);
    const advice = reorder({ ...item, leadDays });
    if (!advice) return [];
    const unitCost = item.selfMade || !bought ? null : Number(bought.unitCost);
    return [{ ...item, ...advice, supplier, unitCost }];
  });
  const soonest = (r: { daysLeft: number | null }) => r.daysLeft ?? Infinity;
  rows.sort((a, b) => soonest(a) - soonest(b) || b.quantity - a.quantity);

  type Row = (typeof rows)[number];
  type Group = { kind: "supplier" | "unknown" | "selfMade"; supplier: Row["supplier"]; rows: Row[] };
  // In the order of what runs out first; what isn't bought from anyone goes last.
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const kind = row.selfMade ? "selfMade" : row.supplier ? "supplier" : "unknown";
    const key = row.supplier?.id ?? kind;
    if (!groups.has(key)) groups.set(key, { kind, supplier: row.supplier, rows: [] });
    groups.get(key)!.rows.push(row);
  }
  const order = { supplier: 0, unknown: 1, selfMade: 2 };
  return {
    rows,
    groups: [...groups.values()].sort((a, b) => order[a.kind] - order[b.kind]),
  };
}
