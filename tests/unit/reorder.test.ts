import { describe, expect, it } from "vitest";
import { reorder } from "@/lib/reorder";

describe("when to buy again", () => {
  it("before the stock runs out while the goods are on their way", () => {
    // 2 a day, 14 days to arrive and 7 spare: from 42 units down.
    expect(reorder({ available: 42, perDay: 2, minStock: null, leadDays: 14 })).toBeNull();
    expect(reorder({ available: 41, perDay: 2, minStock: null, leadDays: 14 })).toEqual({
      orderAt: 42,
      quantity: 61, // back to 42, and 30 days of sales on top
    });
  });

  it("a slow supplier means ordering earlier and more", () => {
    expect(reorder({ available: 100, perDay: 2, minStock: null, leadDays: 60 })?.quantity).toBe(94);
  });

  it("keeps the minimum when that is higher", () => {
    expect(reorder({ available: 49, perDay: 1, minStock: 50, leadDays: 7 })?.quantity).toBe(31);
    expect(reorder({ available: 3, perDay: 0, minStock: 5, leadDays: 14 })?.quantity).toBe(2);
  });

  it("leaves a product alone that doesn't sell and has no minimum", () => {
    expect(reorder({ available: 0, perDay: 0, minStock: null, leadDays: 14 })).toBeNull();
    expect(reorder({ available: 0, perDay: 0, minStock: 0, leadDays: 14 })).toBeNull();
  });
});
