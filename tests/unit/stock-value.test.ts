import { describe, it, expect } from "vitest";
import { Prisma } from "@/generated/prisma";
import { stockValue } from "@/lib/inventory-value";
import { bikesFromPart, isCkd, sellableUnits } from "@/lib/stock";
import { allocateLandedCost } from "@/server/services/landed-cost.service";
import { correctPurchasedStock } from "@/server/services/purchases.service";
import { StockBook } from "@/server/services/stock.service";

const D = (n: number) => new Prisma.Decimal(n);

const part = (quantity: number, onHand: number, reserved = 0, unitCost = 0) => ({
  quantity,
  component: { quantityOnHand: onHand, reservedQty: reserved, unitCost },
});

describe("sellableUnits", () => {
  it("leaves out what is promised to waiting orders, and is never negative", () => {
    expect(sellableUnits({ quantityOnHand: 10, reservedQty: 3 })).toBe(7);
    expect(sellableUnits({ quantityOnHand: 2, reservedQty: 3 })).toBe(0);
  });

  it("counts a CKD bike by its scarcest part", () => {
    const bike = { quantityOnHand: 0, reservedQty: 0, components: [part(1, 8), part(2, 20, 11)] };
    expect(isCkd(bike)).toBe(true);
    expect(sellableUnits(bike)).toBe(4);
    expect(sellableUnits({ ...bike, assembled: true, quantityOnHand: 3 })).toBe(3);
  });

  it("does not lose a bike to rounding", () => {
    expect(bikesFromPart(part(0.1, 0.3))).toBe(3);
  });
});

describe("stockValue", () => {
  const money = { quantityOnHand: 4, reservedQty: 1, unitCost: 250 };
  it("values own stock, promised units included", () => {
    expect(stockValue({ ...money, components: [] })).toEqual({
      ckd: false,
      quantity: 4,
      unitCost: 250,
      value: 1000,
    });
  });
  it("counts the parts of a CKD bike only where they lie", () => {
    const bike = { ...money, quantityOnHand: 0, components: [part(1, 5, 0, 100), part(2, 6, 0, 10)] };
    expect(stockValue(bike)).toEqual({ ckd: true, quantity: 3, unitCost: 120, value: 0 });
  });
});

const book = (onHand: number, unitCost: number) =>
  new StockBook([
    { id: "p", sku: "p", name: "p", quantityOnHand: D(onHand), reservedQty: D(0), unitCost: D(unitCost) },
  ]);
const valueOf = (b: StockBook) => b.row("p").quantityOnHand.times(b.row("p").unitCost).toNumber();

describe("correctPurchasedStock: editing a purchase", () => {
  const edit = (onHand: number, unitCost: number, was: [number, number], now: [number, number]) => {
    const b = book(onHand, unitCost);
    const before = valueOf(b);
    const change = correctPurchasedStock(
      b,
      "p",
      { quantity: D(was[0]), value: D(was[1]) },
      { quantity: D(now[0]), value: D(now[1]) }
    ).toNumber();
    expect(valueOf(b) - before).toBeCloseTo(change, 0); // ledger and shelf move together
    return { change, onHand: b.row("p").quantityOnHand.toNumber(), unitCost: b.row("p").unitCost.toNumber() };
  };

  it("corrects the price of units that are all still there", () => {
    expect(edit(10, 100, [10, 1000], [10, 1200])).toEqual({ change: 200, onHand: 10, unitCost: 120 });
  });
  it("gives only the unsold part of a price correction to the stock", () => {
    expect(edit(4, 100, [10, 1000], [10, 1200])).toEqual({ change: 80, onHand: 4, unitCost: 120 });
  });
  it("adds and removes only the difference in units", () => {
    expect(edit(10, 100, [10, 1000], [12, 1200])).toEqual({ change: 200, onHand: 12, unitCost: 100 });
    expect(edit(10, 100, [10, 1000], [7, 700])).toEqual({ change: -300, onHand: 7, unitCost: 100 });
  });
  it("changes nothing when nothing changed", () => {
    expect(edit(3, 90, [10, 1000], [10, 1000])).toEqual({ change: 0, onHand: 3, unitCost: 90 });
  });
  it("takes out a product that is no longer on the purchase", () => {
    expect(edit(10, 100, [10, 1000], [0, 0])).toEqual({ change: -1000, onHand: 0, unitCost: 0 });
  });
  it("accepts goods that were free", () => {
    expect(edit(10, 0, [10, 0], [10, 500])).toEqual({ change: 500, onHand: 10, unitCost: 50 });
  });
});

describe("allocateLandedCost: import costs", () => {
  const line = (productId: string, quantity: number, lineTotal: number) => ({
    productId,
    quantity: D(quantity),
    lineTotal: D(lineTotal),
  });
  it("gives the units already sold their share as HPP", () => {
    const [a, b] = allocateLandedCost(
      [line("a", 10, 3000), line("b", 5, 1000)],
      (id) => D(id === "a" ? 5 : 50),
      D(400)
    );
    expect([a.toInventory, a.toCOGS].map(Number)).toEqual([150, 150]);
    expect([b.toInventory, b.toCOGS].map(Number)).toEqual([100, 0]);
  });
  it("counts the stock of a product on two lines once", () => {
    const [a] = allocateLandedCost([line("a", 5, 500), line("a", 5, 500)], () => D(5), D(100));
    expect([a.toInventory, a.toCOGS].map(Number)).toEqual([50, 50]);
  });
  it("spreads by quantity when the goods were free", () => {
    const rows = allocateLandedCost([line("a", 1, 0), line("b", 3, 0)], () => D(9), D(100));
    expect(rows.map((r) => Number(r.allocated))).toEqual([25, 75]);
  });
});
