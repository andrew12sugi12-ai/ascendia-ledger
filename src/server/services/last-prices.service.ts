import { prisma } from "@/lib/prisma";
import { POSTED } from "@/server/sale-status";

/** What a toko last paid per product: the price on its latest invoice. */
export async function getLastPrices(customerId: string, exceptSaleId?: string) {
  const lines = await prisma.saleLine.findMany({
    where: {
      unitPrice: { gt: 0 },
      sale: { customerId, status: { in: POSTED }, id: { not: exceptSaleId } },
    },
    orderBy: [{ sale: { date: "desc" } }, { sale: { createdAt: "desc" } }, { id: "asc" }],
    distinct: ["productId"],
    select: { productId: true, unitPrice: true, sale: { select: { date: true } } },
  });
  return Object.fromEntries(
    lines.map((l) => [l.productId, { price: Number(l.unitPrice), date: l.sale.date }])
  );
}

export type LastPrices = Awaited<ReturnType<typeof getLastPrices>>;
