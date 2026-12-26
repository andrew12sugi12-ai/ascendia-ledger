// Pure date / allocation maths behind the dashboards. No database access, so the
// rules that decide what counts as "late" or "on target" are unit-tested.

export const DAY_MS = 86_400_000;

export function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function endOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function addDays(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export function dayDiff(from: Date, to: Date) {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / DAY_MS);
}

/**
 * This month so far, and the SAME days of last month. Comparing a part-month
 * with a whole month would make every month look like a collapse until its end.
 */
export function monthToDate(now: Date) {
  const y = now.getFullYear();
  const m = now.getMonth();
  const lastDayPrev = new Date(y, m, 0).getDate();
  return {
    start: new Date(y, m, 1),
    end: endOfDay(now),
    prevStart: new Date(y, m - 1, 1),
    prevEnd: endOfDay(new Date(y, m - 1, Math.min(now.getDate(), lastDayPrev))),
  };
}

/**
 * How many months a range of days covers. A whole calendar month is exactly 1,
 * however long it is, so a monthly target is met or missed by the sales alone.
 */
export function monthsCovered(start: Date, end: Date) {
  let months = 0;
  for (
    let first = new Date(start.getFullYear(), start.getMonth(), 1);
    first <= end;
    first = new Date(first.getFullYear(), first.getMonth() + 1, 1)
  ) {
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const from = start > first ? start : first;
    const to = end < last ? end : last;
    months += (dayDiff(from, to) + 1) / last.getDate();
  }
  return months;
}

/** Percentage change, or null when there is no base to compare against. */
export function pctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * Apply `credit` (payments, returns, rebates) to the oldest items first and
 * return what is still open — the same rule the customer aging report uses.
 * An item with no due date (an opening balance) is settled first.
 */
export function allocateOldestFirst<T extends { due: Date | null; amount: number }>(
  items: T[],
  credit: number
): (T & { open: number })[] {
  const sorted = [...items].sort((a, b) => (a.due?.getTime() ?? 0) - (b.due?.getTime() ?? 0));
  let remaining = credit;
  const out: (T & { open: number })[] = [];
  for (const item of sorted) {
    const applied = Math.min(item.amount, Math.max(0, remaining));
    remaining -= applied;
    const open = Math.round((item.amount - applied) * 100) / 100;
    if (open > 0) out.push({ ...item, open });
  }
  return out;
}

/** Split open items by how late they are. `days` is negative when overdue. */
export function lateBuckets(items: { open: number; days: number }[]) {
  const out = { notDue: 0, late30: 0, lateOver30: 0, total: 0 };
  for (const i of items) {
    if (i.days >= 0) out.notDue += i.open;
    else if (i.days >= -30) out.late30 += i.open;
    else out.lateOver30 += i.open;
    out.total += i.open;
  }
  return out;
}

/** Where a salesman should be today, and what is left to do, for a monthly target. */
export function targetPace(actual: number, target: number, now: Date) {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const day = now.getDate();
  const daysLeft = daysInMonth - day + 1; // today still counts
  const remaining = Math.max(0, target - actual);
  return {
    donePct: target > 0 ? (actual / target) * 100 : 0,
    pacePct: (day / daysInMonth) * 100,
    remaining,
    daysLeft,
    perDay: remaining / daysLeft,
    onPace: target > 0 && actual >= (target * day) / daysInMonth,
  };
}

/** Clean axis ticks that always include zero. */
export function niceTicks(min: number, max: number, count = 3): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (hi === lo) return [0, 1];
  const raw = (hi - lo) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let i = Math.floor(lo / step); i <= Math.ceil(hi / step); i++) ticks.push(i * step);
  return ticks;
}
