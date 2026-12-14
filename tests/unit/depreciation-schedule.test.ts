import { describe, it, expect } from "vitest";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";

const r2 = (n: number) => Math.round(n * 100) / 100;
const sum = (rows: { amount: number }[]) => r2(rows.reduce((s, r) => s + r.amount, 0));
const base = {
  acquisitionCost: 120_000_000,
  salvageValue: 0,
  usefulLifeMonths: 60,
  startDate: new Date(2027, 0, 15),
};

describe("buildDepreciationSchedule — total depreciation reconciles to cost - salvage", () => {
  for (const method of ["STRAIGHT_LINE", "DECLINING_BALANCE"] as const) {
    it(`${method}: accumulated = cost - salvage, final book value = salvage`, () => {
      const rows = buildDepreciationSchedule({ ...base, salvageValue: 20_000_000, method });
      expect(rows).toHaveLength(60);
      expect(sum(rows)).toBe(100_000_000); // 120m - 20m salvage
      expect(rows[rows.length - 1].bookValueAfter).toBe(20_000_000);
    });
  }
});

describe("straight-line", () => {
  it("even monthly amount = (cost - salvage) / months", () => {
    const rows = buildDepreciationSchedule({ ...base, method: "STRAIGHT_LINE" });
    expect(rows[0].amount).toBe(2_000_000); // 120m / 60
    expect(rows[0].bookValueAfter).toBe(118_000_000);
    expect(rows[59].bookValueAfter).toBe(0);
  });

  it("rounding residue lands on the last period, book value hits zero exactly", () => {
    const rows = buildDepreciationSchedule({ acquisitionCost: 1_000_000, salvageValue: 0, usefulLifeMonths: 3, method: "STRAIGHT_LINE", startDate: new Date(2027, 0, 1) });
    expect(sum(rows)).toBe(1_000_000);
    expect(rows[2].bookValueAfter).toBe(0);
  });
});

describe("declining balance", () => {
  it("first period depreciates more than straight-line (front-loaded)", () => {
    const db = buildDepreciationSchedule({ ...base, method: "DECLINING_BALANCE" });
    const sl = buildDepreciationSchedule({ ...base, method: "STRAIGHT_LINE" });
    expect(db[0].amount).toBeGreaterThan(sl[0].amount);
    // double-declining monthly rate = 2/60; first month = 120m * (2/60) = 4,000,000
    expect(db[0].amount).toBe(4_000_000);
  });

  it("never drops below salvage and ends exactly at salvage", () => {
    const rows = buildDepreciationSchedule({ ...base, salvageValue: 30_000_000, method: "DECLINING_BALANCE" });
    expect(rows.every((r) => r.bookValueAfter >= 30_000_000 - 0.001)).toBe(true);
    expect(rows[rows.length - 1].bookValueAfter).toBe(30_000_000);
    expect(sum(rows)).toBe(90_000_000);
  });
});

describe("edge cases", () => {
  it("salvage >= cost: nothing depreciates", () => {
    const rows = buildDepreciationSchedule({ acquisitionCost: 10_000_000, salvageValue: 10_000_000, usefulLifeMonths: 12, method: "STRAIGHT_LINE", startDate: new Date(2027, 0, 1) });
    expect(sum(rows)).toBe(0);
    expect(rows.every((r) => r.bookValueAfter === 10_000_000)).toBe(true);
  });

  it("steps one month per period from the acquisition month", () => {
    const rows = buildDepreciationSchedule({ ...base, method: "STRAIGHT_LINE" });
    expect(rows[0].periodDate.getMonth()).toBe(0); // Jan
    expect(rows[1].periodDate.getMonth()).toBe(1); // Feb
  });
});
