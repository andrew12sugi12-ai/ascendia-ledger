// An order can go out in several trips, each with its own surat jalan. These add up
// what is where, per product, because a product may be on several lines of a sale.

type Goods = { productId: string; quantity: unknown }[];
type Note = { status: string; lines: Goods };

function perProduct(goods: Goods) {
  const total = new Map<string, number>();
  for (const { productId, quantity } of goods) {
    total.set(productId, (total.get(productId) ?? 0) + Number(quantity));
  }
  return total;
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Per product: what was sold, what arrived, what is on its way and what is left. */
export function deliveryProgress(sold: Goods, notes: Note[]) {
  const of = (status: string) =>
    perProduct(notes.filter((n) => n.status === status).flatMap((n) => n.lines));
  const delivered = of("DELIVERED");
  const onTheWay = of("DRAFT");
  return [...perProduct(sold)].map(([productId, quantity]) => {
    const arrived = delivered.get(productId) ?? 0;
    const going = onTheWay.get(productId) ?? 0;
    return {
      productId,
      quantity: round3(quantity),
      delivered: round3(arrived),
      onTheWay: round3(going),
      /** Not on any surat jalan yet. */
      left: Math.max(0, round3(quantity - arrived - going)),
    };
  });
}

export type DeliveryProgress = ReturnType<typeof deliveryProgress>;

export const fullyDelivered = (progress: DeliveryProgress) =>
  progress.every((p) => p.delivered >= p.quantity);
