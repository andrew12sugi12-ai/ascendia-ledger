import type { LoanInterestMethod, LoanRepaymentFrequency } from "@/generated/prisma";

export function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// Add whole months, clamping to the last day of the target month (31 Jan + 1
// month -> 28/29 Feb, not 2/3 Mar).
export function addMonths(date: Date, n: number): Date {
  const r = new Date(date);
  const day = r.getDate();
  r.setMonth(r.getMonth() + n);
  if (r.getDate() < day) r.setDate(0);
  return r;
}

export type ScheduleRow = {
  sequence: number;
  dueDate: Date;
  principalDue: number;
  interestDue: number;
  totalDue: number;
};

export type ScheduleParams = {
  principal: number;
  annualInterestRate: number; // fraction, e.g. 0.12
  interestMethod: LoanInterestMethod;
  frequency: LoanRepaymentFrequency;
  termMonths: number;
  firstDueDate: Date;
};

/**
 * Build a loan's repayment schedule. Pure function — no DB. Supports:
 *  - FLAT: interest on the original principal, spread evenly.
 *  - EFEKTIF: equal principal, interest on the declining balance.
 *  - ANUITAS: equal total installment, interest on the declining balance.
 *  - BULLET (frequency): one payment at maturity, simple interest for the term.
 * Rounding residue lands on the final installment's principal so the principal
 * repaid sums to exactly the amount borrowed.
 */
export function buildSchedule(p: ScheduleParams): ScheduleRow[] {
  const periodMonths = p.frequency === "MONTHLY" ? 1 : p.frequency === "QUARTERLY" ? 3 : p.termMonths;
  const n = p.frequency === "BULLET" ? 1 : Math.max(1, Math.round(p.termMonths / periodMonths));
  const ratePerPeriod = p.annualInterestRate * (periodMonths / 12);

  const principals: number[] = [];
  const interests: number[] = [];

  if (p.frequency === "BULLET") {
    principals.push(p.principal);
    interests.push(round2(p.principal * p.annualInterestRate * (p.termMonths / 12)));
  } else if (p.interestMethod === "FLAT") {
    const principalPer = p.principal / n;
    const totalInterest = p.principal * p.annualInterestRate * (p.termMonths / 12);
    const interestPer = totalInterest / n;
    for (let i = 0; i < n; i++) {
      principals.push(round2(principalPer));
      interests.push(round2(interestPer));
    }
  } else if (p.interestMethod === "EFEKTIF") {
    const principalPer = p.principal / n;
    let outstanding = p.principal;
    for (let i = 0; i < n; i++) {
      interests.push(round2(outstanding * ratePerPeriod));
      principals.push(round2(principalPer));
      outstanding -= principalPer;
    }
  } else {
    // ANUITAS (annuity)
    const i = ratePerPeriod;
    const payment = i === 0 ? p.principal / n : (p.principal * i) / (1 - Math.pow(1 + i, -n));
    let outstanding = p.principal;
    for (let k = 0; k < n; k++) {
      const interest = outstanding * i;
      const principalPart = payment - interest;
      interests.push(round2(interest));
      principals.push(round2(principalPart));
      outstanding -= principalPart;
    }
  }

  // Force the principal repaid to sum to exactly the amount borrowed.
  const principalSum = principals.reduce((s, v) => s + v, 0);
  principals[n - 1] = round2(principals[n - 1] + (p.principal - principalSum));

  const rows: ScheduleRow[] = [];
  for (let i = 0; i < n; i++) {
    const principalDue = principals[i];
    const interestDue = interests[i];
    rows.push({
      sequence: i + 1,
      dueDate: addMonths(p.firstDueDate, i * periodMonths),
      principalDue,
      interestDue,
      totalDue: round2(principalDue + interestDue),
    });
  }
  return rows;
}
