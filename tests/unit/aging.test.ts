import { describe, it, expect } from "vitest";
import { computeAging } from "@/server/services/balances.service";

const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

describe("computeAging — AR aging buckets with oldest-first credit application", () => {
  it("places a fresh unpaid invoice in the 0–30 bucket", () => {
    const a = computeAging([{ due: daysAgo(5), amount: 100 }], 0);
    expect(a).toMatchObject({ b0_30: 100, b31_60: 0, b61_90: 0, b90: 0, total: 100 });
  });

  it("returns all zeros when credit fully covers the debt", () => {
    const a = computeAging([{ due: daysAgo(5), amount: 100 }], 100);
    expect(a).toMatchObject({ b0_30: 0, b31_60: 0, b61_90: 0, b90: 0, total: 0 });
  });

  it("applies credit to the OLDEST invoice first (FIFO)", () => {
    // 150 paid against a 60-day-old 100 then a 10-day-old 100:
    // oldest fully cleared, 50 remains open on the recent one -> 0–30 bucket.
    const a = computeAging(
      [
        { due: daysAgo(60), amount: 100 },
        { due: daysAgo(10), amount: 100 },
      ],
      150
    );
    expect(a).toMatchObject({ b0_30: 50, b31_60: 0, b61_90: 0, b90: 0, total: 50 });
  });

  it("sorts each remaining open item into the right bucket", () => {
    const a = computeAging(
      [
        { due: daysAgo(10), amount: 10 }, // 0–30
        { due: daysAgo(45), amount: 20 }, // 31–60
        { due: daysAgo(75), amount: 30 }, // 61–90
        { due: daysAgo(120), amount: 40 }, // 90+
      ],
      0
    );
    expect(a).toMatchObject({ b0_30: 10, b31_60: 20, b61_90: 30, b90: 40, total: 100 });
  });

  it("treats a null due date (opening balance) as current (0 days)", () => {
    const a = computeAging([{ due: null, amount: 250 }], 0);
    expect(a).toMatchObject({ b0_30: 250, total: 250 });
  });

  it("never goes negative when credit exceeds the total owed", () => {
    const a = computeAging([{ due: daysAgo(5), amount: 100 }], 500);
    expect(a).toMatchObject({ b0_30: 0, total: 0 });
  });

  it("rounds open amounts to 2 decimals", () => {
    const a = computeAging([{ due: daysAgo(5), amount: 99.999 }], 0);
    expect(a.total).toBe(100);
  });
});
