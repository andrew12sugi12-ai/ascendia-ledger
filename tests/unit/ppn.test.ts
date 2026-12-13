import { describe, it, expect } from "vitest";
import { ppnOn, ppnDpp, PPN_EFFECTIVE_RATE } from "@/lib/company";

describe("ppnOn — output VAT on a net goods amount (effective 11%)", () => {
  it("is 11% of the selling price for a round amount", () => {
    expect(ppnOn(10_000_000)).toBe(1_100_000);
  });

  it("rounds to whole rupiah", () => {
    expect(ppnOn(1)).toBe(0); // 0.11 → 0
    expect(ppnOn(5)).toBe(1); // 0.55 → 1
    expect(ppnOn(123_456)).toBe(Math.round(123_456 * PPN_EFFECTIVE_RATE));
  });

  it("returns 0 for zero or negative input", () => {
    expect(ppnOn(0)).toBe(0);
    expect(ppnOn(-1000)).toBe(0);
  });

  it("the effective rate really is 11%", () => {
    expect(PPN_EFFECTIVE_RATE).toBeCloseTo(0.11, 10);
  });
});

describe("ppnDpp — the faktur's DPP Nilai Lain (11/12 of price)", () => {
  it("is 11/12 of the selling price", () => {
    expect(ppnDpp(12_000_000)).toBe(11_000_000);
  });

  it("12% of the DPP reconciles to ppnOn (within rounding)", () => {
    const net = 10_000_000;
    const viaDpp = Math.round(ppnDpp(net) * 0.12);
    expect(Math.abs(viaDpp - ppnOn(net))).toBeLessThanOrEqual(1);
  });

  it("returns 0 for non-positive input", () => {
    expect(ppnDpp(0)).toBe(0);
  });
});

describe("gross invariant — customer owes goods + PPN", () => {
  it("grand total = net + ppn", () => {
    const net = 7_500_000;
    const ppn = ppnOn(net);
    expect(net + ppn).toBe(8_325_000); // 7.5m + 825k
  });
});
