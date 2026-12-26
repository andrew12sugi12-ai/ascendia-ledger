import { describe, it, expect } from "vitest";
import {
  formatAmount,
  formatNumber,
  formatPercent,
  parseAmount,
  parseNumber,
  parsePastedAmount,
  tidyAmount,
  tidyNumber,
} from "@/lib/currency";
import { monthsCovered } from "@/lib/dashboard-math";
import { amountIn, betweenDays, readListFilter } from "@/lib/list-params";
import { businessDay, dayOr, monthRange, reportRange, reportToday } from "@/lib/report-dates";

describe("money fields", () => {
  it.each([
    ["1234567", "1.234.567", 1234567],
    ["1.234,5", "1.234,5", 1234.5],
    ["1234,567", "1.234,56", 1234.56],
    ["007", "7", 7],
    [",5", "0,5", 0.5],
    ["12a3", "123", 123],
  ])("typing %s shows %s", (typed, shown, value) => {
    expect(tidyAmount(typed)).toBe(shown);
    expect(parseAmount(shown)).toBe(value);
  });

  it("is empty, not zero, when nothing was typed", () => {
    expect(tidyAmount("")).toBe("");
    expect(parseAmount("")).toBeUndefined();
  });

  it.each([
    ["Rp 1.250.000,50", 1250000.5],
    ["1,250,000.50", 1250000.5],
    ["1.250.000", 1250000],
    ["1,250,000", 1250000],
    ["1250000", 1250000],
    ["1.234,56", 1234.56],
    ["12.5", 12.5],
    ["Rp", undefined],
  ])("reads the pasted amount %s", (pasted, value) => {
    expect(parsePastedAmount(pasted)).toBe(value);
  });

  it("shows a stored amount the way it is typed", () => {
    for (const n of [0, 5, 1234.5, 98765432.1]) expect(parseAmount(formatAmount(n))).toBe(n);
    expect(formatPercent(0.125)).toBe("12,5%");
  });
});

describe("quantity and percentage fields", () => {
  it.each([
    ["12", 12],
    ["2,5", 2.5],
    ["2.5", 2.5],
    ["12,", 12],
    [",5", 0.5],
    ["0.125", 0.125],
    ["1.500", 1500],
    ["1.250.000", 1250000],
    ["1.250,5", 1250.5],
    ["1,250.5", 1250.5],
    ["007", 7],
    ["3 pcs", 3],
    ["", undefined],
    [",", undefined],
  ])("reads %s", (typed, value) => {
    expect(parseNumber(tidyNumber(typed))).toBe(value);
  });

  it("shows a stored number the way it is read", () => {
    for (const n of [0, 5, 2.5, 1500, 2026, 0.125]) expect(parseNumber(formatNumber(n))).toBe(n);
    expect(formatNumber(2026)).toBe("2026");
  });
});

describe("filters in the page's address", () => {
  it("falls back instead of crashing on a date that isn't one", () => {
    for (const bad of [undefined, "", "2026", "2026-13-40", "0002-1-1", "x"]) {
      expect(dayOr(bad, "2026-01-31")).toBe("2026-01-31");
    }
    expect(dayOr("2026-02-28", "x")).toBe("2026-02-28");
    const { start, end, startDate, endDate } = reportRange("", "nonsense");
    expect(end).toBe(reportToday());
    expect(start).toBe(`${end.slice(0, 7)}-01`);
    expect(startDate <= endDate).toBe(true);
  });

  it("reads a month, or takes this one", () => {
    const feb = monthRange("2028-02");
    expect([feb.start.getDate(), feb.end.getDate()]).toEqual([1, 29]);
    for (const bad of ["2026-13", "", undefined, "2026-1"]) {
      expect(monthRange(bad).month).toBe(reportToday().slice(0, 7));
    }
  });

  it("survives a hand-typed address", () => {
    expect(readListFilter({ q: " toko ", page: "-3", from: "abc", status: ["a", "b"] })).toEqual({
      q: "toko",
      status: "",
      from: undefined,
      to: undefined,
      page: 1,
    });
  });

  it("includes the whole last day", () => {
    const { gte, lt } = betweenDays({ from: new Date("2026-01-01"), to: new Date("2026-01-31") });
    expect(gte).toEqual(new Date("2026-01-01"));
    expect(lt).toEqual(new Date("2026-02-01"));
  });

  it("recognises an amount in the search box", () => {
    expect(amountIn("Rp 1.500.000")).toBe(1500000);
    expect(amountIn("INV-2026-01")).toBeUndefined();
  });

  it("puts a moment on its day in Jakarta", () => {
    expect(businessDay(new Date("2025-12-31T17:00:00Z"))).toBe("2026-01-01");
    expect(businessDay(new Date("2026-01-01T00:00:00Z"))).toBe("2026-01-01");
  });
});

describe("monthsCovered: a target for any range of days", () => {
  it("counts every whole month as one, however long it is", () => {
    expect(monthsCovered(new Date(2026, 1, 1), new Date(2026, 1, 28, 23, 59))).toBe(1);
    expect(monthsCovered(new Date(2026, 0, 1), new Date(2026, 2, 31, 23, 59))).toBe(3);
  });
  it("counts part of a month by its days", () => {
    expect(monthsCovered(new Date(2026, 3, 1), new Date(2026, 3, 15, 23, 59))).toBe(0.5);
    expect(monthsCovered(new Date(2026, 3, 16), new Date(2026, 4, 31, 23, 59))).toBe(1.5);
  });
});
