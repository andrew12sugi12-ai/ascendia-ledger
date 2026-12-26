import { describe, it, expect } from "vitest";
import { resolveSaleDiscount } from "@/lib/company";

describe("resolveSaleDiscount (nota potongan)", () => {
  it("returns no discount when nothing is provided", () => {
    expect(resolveSaleDiscount(1_000_000, {})).toEqual({ amount: 0, ratePct: null });
  });

  it("computes a percentage discount, rounded to whole rupiah", () => {
    expect(resolveSaleDiscount(1_000_000, { discountRatePct: 2.5 })).toEqual({
      amount: 25_000,
      ratePct: 2.5,
    });
    // 333,333 * 3% = 9,999.99 -> 10,000
    expect(resolveSaleDiscount(333_333, { discountRatePct: 3 })).toEqual({
      amount: 10_000,
      ratePct: 3,
    });
  });

  it("uses a fixed nominal discount when no rate is given", () => {
    expect(resolveSaleDiscount(1_000_000, { discountAmount: 75_000 })).toEqual({
      amount: 75_000,
      ratePct: null,
    });
  });

  it("prefers percentage over nominal when both are supplied", () => {
    expect(resolveSaleDiscount(1_000_000, { discountRatePct: 5, discountAmount: 90_000 })).toEqual({
      amount: 50_000,
      ratePct: 5,
    });
  });

  it("never exceeds the subtotal", () => {
    expect(resolveSaleDiscount(100_000, { discountAmount: 500_000 }).amount).toBe(100_000);
    expect(resolveSaleDiscount(100_000, { discountRatePct: 150 }).amount).toBe(100_000);
  });

  it("ignores zero / negative inputs", () => {
    expect(resolveSaleDiscount(100_000, { discountRatePct: 0 })).toEqual({ amount: 0, ratePct: null });
    expect(resolveSaleDiscount(100_000, { discountRatePct: -5 })).toEqual({ amount: 0, ratePct: null });
    expect(resolveSaleDiscount(100_000, { discountAmount: -10_000 })).toEqual({ amount: 0, ratePct: null });
  });
});
