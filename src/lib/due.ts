import { addDays, dayDiff } from "@/lib/dashboard-math";

// Due-date rules, in one place so every page agrees on what counts as late.
// Plain utils: both server and client components can import them.

/** Calendar days until a date (0 = today, negative = past). */
export function daysUntil(date: Date | null | undefined, now = new Date()): number | null {
  if (!date) return null;
  return dayDiff(now, date);
}

/** An invoice is late from the day AFTER its due date, not on the day itself. */
export function isPastDue(due: Date, now = new Date()) {
  return dayDiff(now, due) < 0;
}

/**
 * When an invoice should be paid. Older salesman orders were approved without a
 * due date, so fall back to the invoice date plus the toko's agreed terms.
 */
export function invoiceDueDate(sale: { date: Date; dueDate: Date | null }, termDays: number) {
  return sale.dueDate ?? addDays(sale.date, termDays);
}

/**
 * The due date to save on a new invoice, or null when the toko has no agreed
 * terms (same as the sale form). Saved as midnight UTC, like the date inputs,
 * so the edit form shows the same calendar day.
 */
export function dueDateFromTerms(date: Date, termDays: number): Date | null {
  if (termDays <= 0) return null;
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + termDays));
}
