// What of an order to a supplier has arrived, and what its deposit still covers.
// An order isn't booked: only the purchases and payments made for it are.

type Goods = { productId: string; quantity: unknown }[];

const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

/** Per ordered product: how many came in with the purchases of this order. */
export function arrivals(ordered: Goods, purchases: { lines: Goods }[]) {
  const came = new Map<string, number>();
  for (const { productId, quantity } of purchases.flatMap((p) => p.lines)) {
    came.set(productId, (came.get(productId) ?? 0) + Number(quantity));
  }
  return ordered.map(({ productId, quantity }) => {
    const arrived = round(came.get(productId) ?? 0, 3);
    return {
      productId,
      ordered: Number(quantity),
      arrived,
      /** A supplier may send more than was ordered; that leaves nothing to wait for. */
      left: Math.max(0, round(Number(quantity) - arrived, 3)),
    };
  });
}

export type Arrivals = ReturnType<typeof arrivals>;

export type OrderStatus = "waiting" | "partly" | "arrived" | "closed" | "cancelled";

/** `closed`: somebody decided that the rest won't come. */
export function orderStatus(goods: Arrivals, closed: boolean): OrderStatus {
  if (goods.every((g) => g.left === 0)) return "arrived";
  const some = goods.some((g) => g.arrived > 0);
  if (closed) return some ? "closed" : "cancelled";
  return some ? "partly" : "waiting";
}

/**
 * Is a shipment waiting in the port? What reached the warehouse after that was
 * written down is that shipment, so then the port is empty again.
 */
export const isAtPort = (notedAt: Date | null, purchases: { createdAt: Date }[]) =>
  notedAt !== null && !purchases.some((p) => p.createdAt > notedAt);

export const isExpected = (status: OrderStatus) => status === "waiting" || status === "partly";

/**
 * Share a deposit out. It pays the bills of its own order, the oldest first. What
 * is left waits for the rest of the goods, or counts as an ordinary payment once
 * nothing more is expected.
 */
export function settleDeposit<B extends { amount: number }>(
  deposit: number,
  bills: B[],
  waiting: boolean
) {
  let left = deposit;
  const open = bills.map((bill) => {
    const paid = Math.min(bill.amount, left);
    left = round(left - paid, 2);
    return { ...bill, amount: round(bill.amount - paid, 2) };
  });
  return { bills: open, held: waiting ? left : 0, extra: waiting ? 0 : left };
}
