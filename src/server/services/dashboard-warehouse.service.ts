import { prisma } from "@/lib/prisma";
import { DeliveryNoteStatus, SaleStatus } from "@/generated/prisma";
import { addDays, dayDiff, startOfDay } from "@/lib/dashboard-math";
import { deliveryProgress } from "@/lib/delivery";
import { bikesFromPart } from "@/lib/stock";
import { POSTED } from "@/server/sale-status";
import { getStockMovement, runningOut } from "@/server/services/dashboard.service";
import { listExpectedOrders } from "@/server/services/purchase-orders.service";

const units = (lines: { quantity: unknown }[]) => lines.reduce((s, l) => s + Number(l.quantity), 0);

/** The warehouse's day: what to ship, receive and pick. Quantities only, never values. */
export async function getWarehouseDashboard(now = new Date()) {
  const weeks = 6;
  const weekStart = startOfDay(addDays(now, -(weeks * 7 - 1)));

  const [toSend, coming, toReceive, returns, recent, bikes, movement] = await Promise.all([
    prisma.sale.findMany({
      where: { status: SaleStatus.APPROVED },
      select: {
        id: true,
        date: true,
        approvedAt: true,
        customer: { select: { name: true, city: true } },
        lines: {
          select: {
            productId: true,
            quantity: true,
            product: {
              select: { id: true, sku: true, name: true, assembled: true, _count: { select: { components: true } } },
            },
          },
        },
        deliveryNotes: {
          where: { status: { not: DeliveryNoteStatus.CANCELLED } },
          orderBy: { createdAt: "asc" },
          select: {
            number: true,
            status: true,
            lines: { select: { productId: true, quantity: true } },
          },
        },
      },
    }),
    listExpectedOrders(),
    prisma.purchase.findMany({
      where: { receivedAt: null },
      select: { id: true, date: true, supplier: { select: { name: true } }, lines: { select: { quantity: true } } },
    }),
    prisma.salesReturn.findMany({
      where: { receivedAt: null },
      select: { id: true, date: true, customer: { select: { name: true } }, lines: { select: { quantity: true } } },
    }),
    prisma.sale.findMany({
      where: {
        status: { in: POSTED },
        OR: [{ approvedAt: { gte: weekStart } }, { approvedAt: null, date: { gte: weekStart } }, { deliveredAt: { gte: weekStart } }],
      },
      select: { approvedAt: true, date: true, deliveredAt: true },
    }),
    prisma.product.findMany({
      where: { isActive: true, assembled: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        quantityOnHand: true,
        reservedQty: true,
        components: {
          select: {
            quantity: true,
            component: { select: { name: true, quantityOnHand: true, reservedQty: true } },
          },
        },
      },
    }),
    getStockMovement(now),
  ]);

  const oldestFirst = <T extends { waiting: number }>(rows: T[]) => rows.sort((a, b) => b.waiting - a.waiting);

  // Of an order that goes out in parts, only what hasn't arrived yet counts.
  const sending = toSend.map((sale) => {
    const products = new Map(sale.lines.map((l) => [l.productId, l.product]));
    const goods = deliveryProgress(sale.lines, sale.deliveryNotes).flatMap((g) => {
      const quantity = g.quantity - g.delivered;
      return quantity > 0 ? [{ quantity, left: g.left, product: products.get(g.productId)! }] : [];
    });
    return { ...sale, goods };
  });

  const pick = new Map<
    string,
    { id: string; sku: string; name: string; units: number; orders: number; parts: number }
  >();
  for (const s of sending) {
    for (const l of s.goods) {
      const { id, sku, name, assembled, _count } = l.product;
      // A flat-packed bike has no stock of its own: it is picked part by part.
      const parts = assembled ? 0 : _count.components;
      const row = pick.get(id) ?? { id, sku, name, parts, units: 0, orders: 0 };
      row.units += Number(l.quantity);
      row.orders += 1;
      pick.set(id, row);
    }
  }

  const throughput = Array.from({ length: weeks }, (_, i) => ({
    from: addDays(weekStart, i * 7),
    to: addDays(weekStart, i * 7 + 6),
    incoming: 0,
    sent: 0,
  }));
  const bucket = (d: Date) => throughput[Math.floor(dayDiff(weekStart, d) / 7)];
  for (const s of recent) {
    const inBucket = bucket(s.approvedAt ?? s.date);
    if (inBucket) inBucket.incoming += 1;
    const outBucket = s.deliveredAt ? bucket(s.deliveredAt) : undefined;
    if (outBucket) outBucket.sent += 1;
  }

  return {
    toSend: oldestFirst(
      sending.map((s) => ({
        id: s.id,
        name: s.customer.name,
        place: s.customer.city,
        units: units(s.goods),
        partly: s.deliveryNotes.some((n) => n.status === DeliveryNoteStatus.DELIVERED),
        waiting: Math.max(0, dayDiff(s.approvedAt ?? s.date, now)),
        /** The surat jalan everything that is left goes out with, if it was made. */
        note: s.goods.some((g) => g.left > 0)
          ? null
          : (s.deliveryNotes.findLast((n) => n.status === DeliveryNoteStatus.DRAFT)?.number ?? null),
      }))
    ),
    /** Bought, but not here yet. The first one expected comes first. */
    coming: coming.map(({ id, number, supplier, expectedDate, atPort, late, ordered, arrived }) => ({
      id,
      number,
      name: supplier,
      expectedDate,
      atPort,
      late,
      units: ordered - arrived,
    })),
    toReceive: oldestFirst(
      toReceive.map((p) => ({
        id: p.id,
        name: p.supplier.name,
        units: units(p.lines),
        waiting: Math.max(0, dayDiff(p.date, now)),
      }))
    ),
    returns: oldestFirst(
      returns.map((r) => ({
        id: r.id,
        name: r.customer.name,
        units: units(r.lines),
        waiting: Math.max(0, dayDiff(r.date, now)),
      }))
    ),
    pickList: [...pick.values()].sort((a, b) => b.units - a.units),
    runningOut: runningOut(movement).map(({ id, sku, name, available, daysLeft }) => ({
      id,
      sku,
      name,
      available: Math.max(0, available),
      daysLeft: daysLeft ?? 0,
    })),
    throughput,
    bikes: bikes.map((b) => {
      const parts = b.components.map((c) => ({ name: c.component.name, builds: bikesFromPart(c) }));
      const limit = parts.sort((x, y) => x.builds - y.builds)[0];
      return {
        id: b.id,
        name: b.name,
        ready: Math.max(0, Number(b.quantityOnHand) - Number(b.reservedQty)),
        buildable: limit?.builds ?? 0,
        limitedBy: limit?.name ?? null,
      };
    }),
  };
}
