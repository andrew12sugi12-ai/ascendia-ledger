import { describe, it, expect } from "vitest";
import { Prisma } from "@/generated/prisma";
import { InsufficientStockError } from "@/server/errors";
import { StockBook, splitAmount, type StockPart } from "@/server/services/stock.service";

const D = (n: number) => new Prisma.Decimal(n);

// A bike made of 1 frame + 2 wheels, held in memory instead of the database.
function shelf({ assembled = false, reserved = {} as Record<string, number> } = {}) {
  const row = (id: string, quantity: number, unitCost: number) => ({
    id,
    sku: id,
    name: id,
    quantityOnHand: D(quantity),
    reservedQty: D(reserved[id] ?? 0),
    unitCost: D(unitCost),
  });
  const recipe: StockPart[] = [
    { productId: "frame", perUnit: D(1) },
    { productId: "wheel", perUnit: D(2) },
  ];
  const book = new StockBook(
    [row("bike", assembled ? 5 : 0, 1_000_000), row("frame", 10, 500_000), row("wheel", 20, 100_000)],
    assembled ? new Map() : new Map([["bike", recipe]])
  );
  const ids = ["bike", "frame", "wheel"];
  return {
    book,
    onHand: () => Object.fromEntries(ids.map((id) => [id, book.row(id).quantityOnHand.toNumber()])),
    value: () =>
      ids.reduce((s, id) => s + book.row(id).quantityOnHand.times(book.row(id).unitCost).toNumber(), 0),
  };
}

describe("StockBook.take: what a sale takes off the shelf", () => {
  it("takes finished units of an assembled bike and leaves its parts alone", () => {
    const { book, onHand } = shelf({ assembled: true });
    expect(book.take("bike", D(2)).toNumber()).toBe(2_000_000);
    expect(onHand()).toEqual({ bike: 3, frame: 10, wheel: 20 });
  });

  it("takes the parts of a CKD bike, costed from those parts", () => {
    const { book, onHand } = shelf();
    expect(book.take("bike", D(2)).toNumber()).toBe(1_400_000);
    expect(onHand()).toEqual({ bike: 0, frame: 8, wheel: 16 });
  });

  it("takes a normal product from its own stock", () => {
    const { book, onHand } = shelf();
    expect(book.take("wheel", D(3)).toNumber()).toBe(300_000);
    expect(onHand().wheel).toBe(17);
  });

  it("refuses to sell more finished bikes than there are, even with parts to spare", () => {
    expect(() => shelf({ assembled: true }).book.take("bike", D(6))).toThrow(InsufficientStockError);
  });

  it("keeps units promised to a waiting order out of reach of other sales", () => {
    const { book } = shelf({ reserved: { wheel: 18 } });
    expect(() => book.take("bike", D(2))).toThrow(InsufficientStockError);
    expect(book.take("bike", D(1)).toNumber()).toBe(700_000);
    expect(book.take("wheel", D(10), { useReserved: true }).toNumber()).toBe(1_000_000);
  });
});

describe("StockBook: the value of the stock follows the ledger", () => {
  it("puts a returned bike back at the cost it left with, however prices moved", () => {
    const { book, value, onHand } = shelf();
    const before = value();
    const cost = book.take("bike", D(2));
    book.add("wheel", D(4), D(1_000_000)); // dearer wheels arrive in between
    book.putBack("bike", D(2), cost);
    expect(onHand()).toEqual({ bike: 0, frame: 10, wheel: 24 });
    expect(value()).toBeCloseTo(before + 1_000_000, 0);
  });

  it("undoes a return completely", () => {
    const { book, value, onHand } = shelf();
    const before = value();
    book.putBack("bike", D(1), D(650_000));
    expect(value()).toBeCloseTo(before + 650_000, 0);
    expect(book.undoPutBack("bike", D(1), D(650_000)).toNumber()).toBeCloseTo(650_000, 0);
    expect(onHand()).toEqual({ bike: 0, frame: 10, wheel: 20 });
    expect(value()).toBeCloseTo(before, 0);
  });

  it("reports what really left when part of a purchase was sold on", () => {
    const { book, value } = shelf();
    book.add("wheel", D(20), D(6_000_000)); // 40 wheels, 200.000 each on average
    book.take("wheel", D(20));
    const before = value();
    const removed = book.remove("wheel", D(20), D(6_000_000));
    expect(removed.toNumber()).toBe(4_000_000);
    expect(value()).toBe(before - 4_000_000);
  });

  it("never values an empty shelf, nor goes below zero", () => {
    const { book } = shelf();
    expect(book.revalue("bike", D(500)).toNumber()).toBe(0);
    expect(book.revalue("wheel", D(-9_000_000)).toNumber()).toBe(-2_000_000);
    expect(book.row("wheel").unitCost.toNumber()).toBe(0);
  });

  it("refuses to take back units that are no longer there", () => {
    expect(() => shelf().book.remove("frame", D(11), D(1))).toThrow(/only 10 left/);
  });
});

describe("StockBook: units promised to waiting orders", () => {
  it("promises a bike's parts and lets them go again", () => {
    const { book } = shelf();
    book.reserve("bike", D(10));
    expect(() => book.reserve("wheel", D(1))).toThrow(InsufficientStockError);
    book.release("bike", D(10));
    expect(book.row("wheel").reservedQty.toNumber()).toBe(0);
    book.release("bike", D(10));
    expect(book.row("wheel").reservedQty.toNumber()).toBe(0);
  });
});

describe("splitAmount", () => {
  it("never loses or adds a cent", () => {
    const parts = splitAmount(D(100), [D(1), D(1), D(1)]).map(Number);
    expect(parts).toEqual([33.33, 33.33, 33.34]);
    expect(splitAmount(D(10), [D(0), D(0)]).map(Number)).toEqual([5, 5]);
  });
});
