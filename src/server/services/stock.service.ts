import { Prisma } from "@/generated/prisma";
import { InsufficientStockError, UserError } from "@/server/errors";

// ─────────────────────────────────────────────────────────────────────────
// The one place that changes how many units are on the shelf and what they are
// worth. Every document that moves goods opens a StockBook, applies its changes
// to it and saves it, inside its own transaction.
//
// The rule behind every method: the total value of the stock list must stay
// equal to Persediaan (1200) in the ledger. So a method that takes value out or
// puts value in returns, or is given, the exact amount to post.
//
// Units are valued at their average cost. A CKD bike (it has a parts list and is
// not assembled in advance) has no stock of its own: it comes out of, and goes
// back into, its parts.
// ─────────────────────────────────────────────────────────────────────────

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export type StockRow = {
  id: string;
  sku: string;
  name: string;
  quantityOnHand: Decimal;
  /** Promised to orders that are waiting for approval. */
  reservedQty: Decimal;
  unitCost: Decimal;
};

/** What one unit of a product is taken from. */
export type StockPart = { productId: string; perUnit: Decimal };

export function round2(value: Decimal): Decimal {
  return value.toDecimalPlaces(2, D.ROUND_HALF_UP);
}

/** Split an amount over weights, to the cent, with nothing lost or added. */
export function splitAmount(amount: Decimal, weights: Decimal[]): Decimal[] {
  const total = weights.reduce((sum, w) => sum.plus(w), ZERO);
  const even = total.isZero();
  let used = ZERO;
  return weights.map((weight, i) => {
    if (i === weights.length - 1) return amount.minus(used);
    const share = round2(even ? amount.div(weights.length) : amount.times(weight).div(total));
    used = used.plus(share);
    return share;
  });
}

export class StockBook {
  private readonly rows = new Map<string, StockRow>();
  private readonly changed = new Set<string>();

  constructor(
    rows: StockRow[],
    /** Parts of the products that are sold as a set of parts (CKD bikes). */
    private readonly recipes: Map<string, StockPart[]> = new Map()
  ) {
    for (const row of rows) {
      this.rows.set(row.id, {
        ...row,
        quantityOnHand: new D(row.quantityOnHand),
        reservedQty: new D(row.reservedQty),
        unitCost: new D(row.unitCost),
      });
    }
  }

  row(productId: string): Readonly<StockRow> {
    return this.edit(productId, false);
  }

  /** The rows that changed, for saving. */
  changes(): Readonly<StockRow>[] {
    return [...this.changed].map((id) => this.row(id));
  }

  private edit(productId: string, changes = true): StockRow {
    const row = this.rows.get(productId);
    if (!row) {
      throw new UserError(
        "One of these products no longer exists. Reload the page.",
        "Salah satu produk ini sudah tidak ada. Muat ulang halaman."
      );
    }
    if (changes) this.changed.add(productId);
    return row;
  }

  private parts(productId: string): StockPart[] {
    return this.recipes.get(productId) ?? [{ productId, perUnit: new D(1) }];
  }

  /** Blend units into a row at the value they bring. */
  private blendIn(row: StockRow, quantity: Decimal, value: Decimal) {
    const total = row.quantityOnHand.times(row.unitCost).plus(value);
    row.quantityOnHand = row.quantityOnHand.plus(quantity);
    if (row.quantityOnHand.greaterThan(0)) {
      row.unitCost = round2(D.max(total, 0).div(row.quantityOnHand));
    }
  }

  /**
   * Take units out at average cost and return what they cost in total. Units
   * promised to waiting orders are off limits, unless `useReserved` is set: an
   * approval releases its own order first and may then use whatever is there.
   */
  take(productId: string, quantity: Decimal, { useReserved = false } = {}): Decimal {
    let cost = ZERO;
    for (const part of this.parts(productId)) {
      const row = this.edit(part.productId);
      const needed = quantity.times(part.perUnit);
      const free = useReserved ? row.quantityOnHand : row.quantityOnHand.minus(row.reservedQty);
      if (needed.greaterThan(free)) {
        throw new InsufficientStockError(
          row.name,
          D.max(free, 0).toNumber(),
          needed.toNumber(),
          useReserved ? 0 : row.reservedQty.toNumber()
        );
      }
      cost = cost.plus(round2(needed.times(row.unitCost)));
      row.quantityOnHand = row.quantityOnHand.minus(needed);
    }
    return cost;
  }

  /** Bring units back (a return, a cancelled sale) at the cost they left with. */
  putBack(productId: string, quantity: Decimal, value: Decimal) {
    const parts = this.parts(productId);
    // A CKD sale records what the whole bike cost, so share that over its parts
    // the way the parts are priced today.
    const shares = splitAmount(
      value,
      parts.map((p) => p.perUnit.times(this.row(p.productId).unitCost))
    );
    parts.forEach((part, i) =>
      this.blendIn(this.edit(part.productId), quantity.times(part.perUnit), shares[i])
    );
  }

  /** Reverse `putBack`. Returns the value that really left, as `remove` does. */
  undoPutBack(productId: string, quantity: Decimal, value: Decimal): Decimal {
    const parts = this.parts(productId);
    const shares = splitAmount(
      value,
      parts.map((p) => p.perUnit.times(this.row(p.productId).unitCost))
    );
    return parts.reduce(
      (sum, part, i) =>
        sum.plus(this.remove(part.productId, quantity.times(part.perUnit), shares[i])),
      ZERO
    );
  }

  /** Add bought or built units, at the value they come in with. */
  add(productId: string, quantity: Decimal, value: Decimal) {
    this.blendIn(this.edit(productId), quantity, value);
  }

  /**
   * Take units out again at the value they came in with (undoing a purchase or
   * a build). Returns the value that really left the shelf. That is less than
   * `value` when part of it was already sold on, and the caller corrects HPP by
   * the difference. If the stock is worth less than the units being removed, what
   * stays behind is valued at `usualCost`, or else at today's average.
   */
  remove(productId: string, quantity: Decimal, value: Decimal, usualCost?: Decimal): Decimal {
    const row = this.edit(productId);
    if (quantity.greaterThan(row.quantityOnHand)) {
      throw new UserError(
        `${row.name}: only ${row.quantityOnHand} left, so ${quantity} can't be taken out again. Some were already sold or used.`,
        `${row.name}: tersisa ${row.quantityOnHand}, jadi ${quantity} unit tidak bisa ditarik kembali. Sebagian sudah terjual atau terpakai.`,
        "STOCK"
      );
    }
    const before = row.quantityOnHand.times(row.unitCost);
    const left = row.quantityOnHand.minus(quantity);
    let after = before.minus(value);
    if (left.isZero()) after = ZERO;
    else if (after.lessThanOrEqualTo(0) && value.greaterThan(0)) {
      after = left.times(usualCost ?? row.unitCost);
    }
    row.quantityOnHand = left;
    row.unitCost = left.isZero() ? ZERO : round2(after.div(left));
    return round2(before.minus(after));
  }

  /**
   * Change what the units on hand are worth without moving any (a corrected
   * purchase price, import costs). Returns the change that was possible: nothing
   * when the shelf is empty, and never below a value of zero.
   */
  revalue(productId: string, change: Decimal): Decimal {
    const row = this.edit(productId);
    if (row.quantityOnHand.lessThanOrEqualTo(0)) return ZERO;
    const before = row.quantityOnHand.times(row.unitCost);
    const after = D.max(before.plus(change), 0);
    row.unitCost = round2(after.div(row.quantityOnHand));
    return round2(after.minus(before));
  }

  /** Set the number of units to what was counted. Returns the change in value. */
  setCount(productId: string, counted: Decimal): Decimal {
    const row = this.edit(productId);
    const change = counted.minus(row.quantityOnHand);
    row.quantityOnHand = counted;
    return round2(change.times(row.unitCost));
  }

  /** Promise units to a waiting order. */
  reserve(productId: string, quantity: Decimal) {
    for (const part of this.parts(productId)) {
      const row = this.edit(part.productId);
      const needed = quantity.times(part.perUnit);
      const free = row.quantityOnHand.minus(row.reservedQty);
      if (needed.greaterThan(free)) {
        throw new InsufficientStockError(
          row.name,
          D.max(free, 0).toNumber(),
          needed.toNumber(),
          row.reservedQty.toNumber()
        );
      }
      row.reservedQty = row.reservedQty.plus(needed);
    }
  }

  /** Let go of units promised earlier. */
  release(productId: string, quantity: Decimal) {
    for (const part of this.parts(productId)) {
      const row = this.edit(part.productId);
      row.reservedQty = D.max(row.reservedQty.minus(quantity.times(part.perUnit)), 0);
    }
  }
}

async function loadRecipes(tx: Tx, productIds: string[]) {
  const parts = await tx.productComponent.findMany({
    where: { bikeId: { in: productIds }, bike: { assembled: false } },
    orderBy: { componentId: "asc" },
  });
  const recipes = new Map<string, StockPart[]>();
  for (const p of parts) {
    const list = recipes.get(p.bikeId) ?? [];
    list.push({ productId: p.componentId, perUnit: new D(p.quantity) });
    recipes.set(p.bikeId, list);
  }
  return recipes;
}

const fingerprint = (recipes: Map<string, StockPart[]>) =>
  JSON.stringify([...recipes].sort(([a], [b]) => (a < b ? -1 : 1)));

/**
 * Lock the stock behind these products until the transaction ends. Rows are
 * locked in one order everywhere, so two documents that share products wait for
 * each other instead of blocking each other for good.
 */
export async function openStock(tx: Tx, productIds: string[]): Promise<StockBook> {
  const ids = [...new Set(productIds)];
  if (ids.length === 0) return new StockBook([]);
  const recipes = await loadRecipes(tx, ids);
  const all = new Set(ids);
  for (const parts of recipes.values()) for (const p of parts) all.add(p.productId);

  const rows = await tx.$queryRaw<StockRow[]>(Prisma.sql`
    SELECT id, sku, name, "quantityOnHand", "reservedQty", "unitCost"
    FROM "Product" WHERE id IN (${Prisma.join([...all].sort())})
    ORDER BY id FOR UPDATE`);

  // A parts list that changed while we waited would take the wrong parts.
  if (recipes.size > 0 && fingerprint(await loadRecipes(tx, ids)) !== fingerprint(recipes)) {
    throw new UserError(
      "The parts list of one of these bikes was just changed. Please try again.",
      "Daftar komponen salah satu sepeda ini baru saja diubah. Silakan coba lagi."
    );
  }
  return new StockBook(rows, recipes);
}

export async function saveStock(tx: Tx, book: StockBook) {
  for (const row of book.changes()) {
    await tx.product.update({
      where: { id: row.id },
      data: {
        quantityOnHand: row.quantityOnHand,
        reservedQty: row.reservedQty,
        unitCost: row.unitCost,
      },
    });
  }
}
