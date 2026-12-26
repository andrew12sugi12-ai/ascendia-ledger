// When to buy a product again, and how much.

/** Used for a supplier whose delivery time isn't filled in. */
export const DEFAULT_LEAD_DAYS = 14;
/** Spare days, for a delivery that is late or a week that sells more than usual. */
export const SAFETY_DAYS = 7;
/** How long the stock should last once the new goods are in. */
export const COVER_DAYS = 30;

export type ReorderInput = {
  /** Units free to sell. */
  available: number;
  /** Units that leave the warehouse on an average day. */
  perDay: number;
  /** The least somebody wants to keep in stock. */
  minStock: number | null;
  leadDays: number;
};

/**
 * Buy again once the stock would only just last until new goods arrive, or drops
 * below the minimum. Buy what is used up while waiting, and enough for the
 * `COVER_DAYS` after that. Null when there is nothing to buy yet.
 */
export function reorder({ available, perDay, minStock, leadDays }: ReorderInput) {
  const untilArrival = perDay * (leadDays + SAFETY_DAYS);
  const orderAt = Math.max(minStock ?? 0, untilArrival);
  if (orderAt <= 0 || available >= orderAt) return null;
  return { orderAt, quantity: Math.ceil(orderAt + perDay * COVER_DAYS - available - 1e-9) };
}
