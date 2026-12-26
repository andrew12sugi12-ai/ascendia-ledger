// What can still be sold, in one place, so that the sale form, the salesman's
// pages and the dashboards never show different numbers for one product.
// Plain utils: both server and client components can import them.

type Amount = number | { toString(): string };

export type StockedProduct = {
  quantityOnHand: Amount;
  /** Units promised to orders that are waiting for approval. */
  reservedQty: Amount;
  assembled?: boolean;
  components?: {
    quantity: Amount;
    component: { quantityOnHand: Amount; reservedQty: Amount };
  }[];
};

const free = (p: { quantityOnHand: Amount; reservedQty: Amount }) =>
  Number(p.quantityOnHand) - Number(p.reservedQty);

/**
 * A CKD bike has a parts list and is not assembled in advance: it has no stock of
 * its own and is sold as its parts.
 */
export function isCkd(p: { assembled?: boolean; components?: unknown[] }) {
  return !p.assembled && (p.components?.length ?? 0) > 0;
}

/** How many bikes the free stock of one part is enough for. */
export function bikesFromPart(part: NonNullable<StockedProduct["components"]>[number]) {
  return Math.max(0, Math.floor(free(part.component) / Number(part.quantity) + 1e-9));
}

/** Units that can still be promised to a customer. Never below zero. */
export function sellableUnits(p: StockedProduct): number {
  if (!isCkd(p)) return Math.max(0, free(p));
  // A CKD bike goes as far as its scarcest part.
  return Math.min(...p.components!.map(bikesFromPart));
}

/** The parts of a product that `sellableUnits` needs, for a Prisma `select`. */
export const STOCK_SELECT = {
  quantityOnHand: true,
  reservedQty: true,
  assembled: true,
  components: {
    select: {
      quantity: true,
      component: { select: { quantityOnHand: true, reservedQty: true } },
    },
  },
} as const;
