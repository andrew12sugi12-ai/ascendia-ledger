import { describe, expect, it } from "vitest";
import {
  allocateOldestFirst,
  dayDiff,
  lateBuckets,
  monthToDate,
  niceTicks,
  pctChange,
  targetPace,
} from "@/lib/dashboard-math";
import { formatIDRShort } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";

const day = (s: string) => new Date(`${s}T00:00:00`);

describe("monthToDate", () => {
  it("compares with the same days of last month, not the whole month", () => {
    const r = monthToDate(day("2026-12-26"));
    expect(r.start).toEqual(day("2026-12-01"));
    expect(r.prevStart).toEqual(day("2026-11-01"));
    expect(r.prevEnd.getDate()).toBe(26);
  });

  it("stops at the end of a shorter previous month", () => {
    const r = monthToDate(day("2027-03-31"));
    expect(r.prevEnd.getMonth()).toBe(1);
    expect(r.prevEnd.getDate()).toBe(28);
  });

  it("crosses the year boundary", () => {
    expect(monthToDate(day("2027-01-10")).prevStart).toEqual(day("2026-12-01"));
  });
});

describe("dayDiff", () => {
  it("ignores the time of day", () => {
    expect(dayDiff(new Date(2026, 11, 26, 23, 59), new Date(2026, 11, 27, 0, 1))).toBe(1);
    expect(dayDiff(day("2026-12-26"), day("2026-12-20"))).toBe(-6);
  });
});

describe("allocateOldestFirst", () => {
  const items = [
    { id: "new", due: day("2026-12-20"), amount: 300 },
    { id: "opening", due: null, amount: 100 },
    { id: "old", due: day("2026-11-01"), amount: 200 },
  ];

  it("settles the opening balance, then the oldest invoice", () => {
    expect(allocateOldestFirst(items, 250).map((i) => [i.id, i.open])).toEqual([
      ["old", 50],
      ["new", 300],
    ]);
  });

  it("drops fully paid items so they can never show as overdue", () => {
    expect(allocateOldestFirst(items, 600)).toEqual([]);
    expect(allocateOldestFirst(items, 9999)).toEqual([]);
  });
});

describe("lateBuckets", () => {
  it("treats due today as not late", () => {
    const b = lateBuckets([
      { open: 10, days: 0 },
      { open: 20, days: -30 },
      { open: 40, days: -31 },
    ]);
    expect(b).toEqual({ notDue: 10, late30: 20, lateOver30: 40, total: 70 });
  });
});

describe("targetPace", () => {
  it("is on pace when sales match the share of the month gone", () => {
    const p = targetPace(50, 100, day("2026-11-15"));
    expect(p.onPace).toBe(true);
    expect(p.pacePct).toBe(50);
    expect(p.daysLeft).toBe(16);
    expect(p.perDay).toBeCloseTo(50 / 16);
  });

  it("is behind when they don't", () => {
    expect(targetPace(49, 100, day("2026-11-15")).onPace).toBe(false);
  });

  it("asks for nothing more once the target is reached", () => {
    expect(targetPace(120, 100, day("2026-11-30")).remaining).toBe(0);
  });
});

describe("pctChange", () => {
  it("has no answer without a base", () => {
    expect(pctChange(10, 0)).toBeNull();
    expect(pctChange(15, 10)).toBe(50);
  });
});

describe("niceTicks", () => {
  it("always includes zero and covers the data", () => {
    const t = niceTicks(-12, 87);
    expect(t).toContain(0);
    expect(t[0]).toBeLessThanOrEqual(-12);
    expect(t[t.length - 1]).toBeGreaterThanOrEqual(87);
  });

  it("survives an empty chart", () => {
    expect(niceTicks(0, 0)).toEqual([0, 1]);
  });
});

describe("formatIDRShort", () => {
  it("uses the reader's own words for the unit", () => {
    expect(formatIDRShort(1_920_000_000, "id")).toBe("Rp 1,92 miliar");
    expect(formatIDRShort(1_920_000_000, "en")).toBe("Rp 1.92 bn");
    expect(formatIDRShort(6_000_000, "id")).toBe("Rp 6 juta");
    expect(formatIDRShort(648_000, "id")).toBe("Rp 648 ribu");
  });

  it("rolls over instead of showing 1000 of a smaller unit", () => {
    expect(formatIDRShort(999_999, "id")).toBe("Rp 1 juta");
    expect(formatIDRShort(999_999_999, "id")).toBe("Rp 1 miliar");
  });

  it("handles zero, small and negative amounts", () => {
    expect(formatIDRShort(0, "id")).toBe("Rp 0");
    expect(formatIDRShort(-0.2, "id")).toBe("Rp 0");
    expect(formatIDRShort(-2_500_000, "id")).toBe("-Rp 2,5 juta");
  });
});

describe("fill", () => {
  it("picks the word that agrees with the number", () => {
    const s = "{n} {n|order|orders} waiting";
    expect(fill(s, { n: 1 })).toBe("1 order waiting");
    expect(fill(s, { n: 4 })).toBe("4 orders waiting");
    expect(fill(s, { n: 0 })).toBe("0 orders waiting");
  });

  it("leaves unknown names alone", () => {
    expect(fill("{a} {b}", { a: "x" })).toBe("x {b}");
  });
});
