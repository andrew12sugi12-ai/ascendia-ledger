// Expenses that come back every month. A month is written as YYYY-MM.

/** The day it is paid in a month: the 31st is the last day of a shorter one. */
export function dueDay(month: string, dayOfMonth: number): string {
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${month}-${String(Math.min(dayOfMonth, lastDay)).padStart(2, "0")}`;
}

/** Every month from the first one up to today's that nobody recorded or skipped yet. */
export function openMonths(from: string, done: string[], today: string): string[] {
  const last = today.slice(0, 7);
  const handled = new Set(done);
  const months: string[] = [];
  let [year, number] = from.split("-").map(Number);
  for (;;) {
    const month = `${year}-${String(number).padStart(2, "0")}`;
    if (month > last) return months;
    if (!handled.has(month)) months.push(month);
    if (++number > 12) [year, number] = [year + 1, 1];
  }
}
