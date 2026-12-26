import { describe, it, expect } from "vitest";
import { daysUntil, dueDateFromTerms, invoiceDueDate, isPastDue } from "@/lib/due";

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe("due dates", () => {
  it("counts calendar days, whatever the time of day", () => {
    const due = at(2026, 3, 10, 0);
    expect(daysUntil(due, at(2026, 3, 10, 23))).toBe(0);
    expect(daysUntil(due, at(2026, 3, 11, 1))).toBe(-1);
    expect(daysUntil(due, at(2026, 3, 9, 23))).toBe(1);
    expect(daysUntil(null)).toBeNull();
  });

  it("is late from the day after the due date, not on the day", () => {
    const due = at(2026, 3, 10, 0);
    expect(isPastDue(due, at(2026, 3, 10, 23))).toBe(false);
    expect(isPastDue(due, at(2026, 3, 11, 0))).toBe(true);
  });

  it("uses the saved due date, else the invoice date plus the toko's terms", () => {
    const date = at(2026, 3, 1);
    const saved = at(2026, 3, 20);
    expect(invoiceDueDate({ date, dueDate: saved }, 30)).toBe(saved);
    expect(daysUntil(invoiceDueDate({ date, dueDate: null }, 30), date)).toBe(30);
    expect(daysUntil(invoiceDueDate({ date, dueDate: null }, 0), date)).toBe(0);
  });

  it("saves a due date only when the toko has terms, across a month end", () => {
    expect(dueDateFromTerms(at(2026, 1, 31), 0)).toBeNull();
    expect(dueDateFromTerms(at(2026, 1, 31), 30)?.toISOString()).toBe("2026-03-02T00:00:00.000Z");
  });
});
