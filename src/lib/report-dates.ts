// Report date defaults are computed in Asia/Jakarta (WIB) so they match the
// user's calendar regardless of the server's timezone. Using
// `new Date().toISOString()` here would return the UTC date, which resolves to
// "yesterday" during WIB early-morning hours and on UTC-hosted servers
// (e.g. Railway) — making same-day entries look missing in reports.
const TZ = "Asia/Jakarta";

// en-CA formats as YYYY-MM-DD.
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

/** The calendar day a stored date stands for, as YYYY-MM-DD (sorts as text). */
export function businessDay(date: Date): string {
  return DAY.format(date);
}

// Today's calendar date in WIB, as YYYY-MM-DD.
export function reportToday(): string {
  return businessDay(new Date());
}

/**
 * Today as a business date: midnight UTC of the WIB calendar day, exactly what a
 * date input saves. Use it wherever the app itself dates something (an approval,
 * a cleared giro, a form's default). A plain `new Date()` is still yesterday in
 * UTC until 07:00 WIB, which puts a 1 January entry into December.
 */
export function businessToday(): Date {
  return new Date(`${reportToday()}T00:00:00.000Z`);
}

// First day of the current WIB month, as YYYY-MM-DD.
export function reportFirstOfMonth(): string {
  return `${reportToday().slice(0, 7)}-01`;
}

/** A YYYY-MM-DD from the page's address, or `fallback` when it isn't a date. */
export function dayOr(value: string | undefined, fallback: string): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  return Number.isNaN(new Date(value).getTime()) ? fallback : value;
}

/** The day a report looks at, from the page's address: today by default. */
export function reportDay(value?: string) {
  const day = dayOr(value, reportToday());
  return { day, date: new Date(`${day}T23:59:59`) };
}

/** The days a report covers, from the page's address: this month so far by default. */
export function reportRange(from?: string, to?: string) {
  const start = dayOr(from, reportFirstOfMonth());
  const { day: end, date: endDate } = reportDay(to);
  return { start, end, startDate: new Date(`${start}T00:00:00`), endDate };
}

/** A YYYY-MM-DD as it is written on the reports. */
export const reportDate = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

/** The month picked in the page's address (YYYY-MM), or this month, and its days. */
export function monthRange(value?: string) {
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(value ?? "")
    ? (value as string)
    : reportToday().slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  return {
    month,
    start: new Date(year, number - 1, 1),
    end: new Date(year, number, 0, 23, 59, 59),
  };
}

// Current WIB year and 0-indexed month, for building month ranges.
export function reportYearMonth(): { year: number; month: number } {
  const [y, m] = reportToday().split("-").map(Number);
  return { year: y, month: m - 1 };
}

// Format a locally-constructed Date as YYYY-MM-DD from its own calendar
// components (timezone-independent — never round-trips through UTC).
export function isoFromLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
