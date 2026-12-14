import { describe, it, expect } from "vitest";
import { buildSchedule, addMonths } from "@/lib/loan-schedule";

const round2 = (n: number) => Math.round(n * 100) / 100;
const sumPrincipal = (rows: { principalDue: number }[]) => round2(rows.reduce((s, r) => s + r.principalDue, 0));
const base = {
  principal: 120_000_000,
  annualInterestRate: 0.12,
  termMonths: 12,
  firstDueDate: new Date(2027, 0, 15),
};

describe("buildSchedule — principal always reconciles to the amount borrowed", () => {
  for (const method of ["FLAT", "EFEKTIF", "ANUITAS"] as const) {
    it(`${method}: 12 monthly installments, principal sums exactly`, () => {
      const rows = buildSchedule({ ...base, interestMethod: method, frequency: "MONTHLY" });
      expect(rows).toHaveLength(12);
      expect(sumPrincipal(rows)).toBe(120_000_000);
    });
  }
});

describe("buildSchedule — interest method shapes", () => {
  it("FLAT: equal installments; interest = principal × rate × years / n", () => {
    const rows = buildSchedule({ ...base, interestMethod: "FLAT", frequency: "MONTHLY" });
    // 120m × 12% × 1yr = 14.4m total interest / 12 = 1.2m each; principal 10m each
    expect(rows[0].interestDue).toBe(1_200_000);
    expect(rows[0].principalDue).toBe(10_000_000);
    expect(rows[11].interestDue).toBe(1_200_000);
  });

  it("EFEKTIF: equal principal, interest declines on the balance", () => {
    const rows = buildSchedule({ ...base, interestMethod: "EFEKTIF", frequency: "MONTHLY" });
    expect(rows[0].principalDue).toBe(10_000_000);
    expect(rows[0].interestDue).toBe(1_200_000); // 120m × 1%/mo
    expect(rows[1].interestDue).toBe(1_100_000); // 110m × 1%/mo
    expect(rows[0].interestDue).toBeGreaterThan(rows[11].interestDue);
  });

  it("ANUITAS: equal total installment every period", () => {
    const rows = buildSchedule({ ...base, interestMethod: "ANUITAS", frequency: "MONTHLY" });
    const totals = rows.map((r) => r.totalDue);
    // all equal within a rupiah (rounding lands on the last principal)
    for (let i = 1; i < totals.length; i++) {
      expect(Math.abs(totals[i] - totals[0])).toBeLessThanOrEqual(0.01);
    }
  });

  it("BULLET: one payment, full principal + simple interest for the term", () => {
    const rows = buildSchedule({
      principal: 100_000_000,
      annualInterestRate: 0.1,
      termMonths: 6,
      firstDueDate: new Date(2027, 0, 15),
      interestMethod: "FLAT",
      frequency: "BULLET",
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].principalDue).toBe(100_000_000);
    expect(rows[0].interestDue).toBe(5_000_000); // 100m × 10% × 0.5yr
  });

  it("QUARTERLY: 4 installments for a 12-month term", () => {
    const rows = buildSchedule({ ...base, interestMethod: "EFEKTIF", frequency: "QUARTERLY" });
    expect(rows).toHaveLength(4);
    expect(sumPrincipal(rows)).toBe(120_000_000);
    expect(rows[0].interestDue).toBe(3_600_000); // 120m × 3%/quarter
  });

  it("zero-interest loan: no interest, principal spread evenly", () => {
    const rows = buildSchedule({ ...base, annualInterestRate: 0, interestMethod: "ANUITAS", frequency: "MONTHLY" });
    expect(rows.every((r) => r.interestDue === 0)).toBe(true);
    expect(sumPrincipal(rows)).toBe(120_000_000);
  });
});

describe("addMonths — clamps to end of a shorter month", () => {
  it("31 Jan + 1 month → last day of Feb", () => {
    const d = addMonths(new Date(2027, 0, 31), 1);
    expect(d.getMonth()).toBe(1); // February
    expect(d.getDate()).toBe(28); // 2027 is not a leap year
  });

  it("steps by whole months from the first due date", () => {
    const rows = buildSchedule({ ...base, interestMethod: "FLAT", frequency: "MONTHLY" });
    expect(rows[0].dueDate.getMonth()).toBe(0); // Jan
    expect(rows[1].dueDate.getMonth()).toBe(1); // Feb
    expect(rows[11].dueDate.getMonth()).toBe(11); // Dec
  });
});
