import type { DepreciationMethod } from "@/generated/prisma";
import { round2, addMonths } from "@/lib/loan-schedule";

export type DepreciationRow = {
  sequence: number;
  periodDate: Date;
  amount: number;
  bookValueAfter: number;
};

export type DepreciationParams = {
  acquisitionCost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  method: DepreciationMethod;
  startDate: Date; // depreciation starts in the acquisition month
};

/**
 * Build a monthly depreciation schedule. Pure — no DB.
 *  - STRAIGHT_LINE: (cost - salvage) / months, even; rounding residue on the
 *    final period so accumulated depreciation equals cost - salvage exactly.
 *  - DECLINING_BALANCE: double-declining (monthly rate 2/months) on the book
 *    value, never below salvage; the final period brings book value to salvage.
 * Book value after the last period is always the salvage value.
 */
export function buildDepreciationSchedule(p: DepreciationParams): DepreciationRow[] {
  const months = Math.max(1, Math.floor(p.usefulLifeMonths));
  const depreciable = round2(p.acquisitionCost - p.salvageValue);
  const rows: DepreciationRow[] = [];

  if (depreciable <= 0) {
    // Nothing to depreciate (salvage >= cost).
    for (let i = 0; i < months; i++) {
      rows.push({ sequence: i + 1, periodDate: addMonths(p.startDate, i), amount: 0, bookValueAfter: round2(p.acquisitionCost) });
    }
    return rows;
  }

  if (p.method === "STRAIGHT_LINE") {
    const per = depreciable / months;
    let accumulated = 0;
    for (let i = 0; i < months; i++) {
      let amt = round2(per);
      if (i === months - 1) amt = round2(depreciable - accumulated); // residue on the last period
      accumulated = round2(accumulated + amt);
      rows.push({
        sequence: i + 1,
        periodDate: addMonths(p.startDate, i),
        amount: amt,
        bookValueAfter: round2(p.acquisitionCost - accumulated),
      });
    }
    return rows;
  }

  // DECLINING_BALANCE (double-declining)
  const monthlyRate = 2 / months;
  let book = round2(p.acquisitionCost);
  for (let i = 0; i < months; i++) {
    let amt: number;
    if (i === months - 1) {
      amt = round2(book - p.salvageValue); // land exactly on salvage
    } else {
      amt = round2(book * monthlyRate);
      if (book - amt < p.salvageValue) amt = round2(book - p.salvageValue);
    }
    if (amt < 0) amt = 0;
    book = round2(book - amt);
    rows.push({ sequence: i + 1, periodDate: addMonths(p.startDate, i), amount: amt, bookValueAfter: book });
  }
  return rows;
}
