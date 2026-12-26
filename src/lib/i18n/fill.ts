import type { Dict } from "@/lib/i18n/dictionaries";

/**
 * Fill a dictionary template. `{n}` inserts a value; `{n|day|days}` picks the
 * word that agrees with it, so English never reads "1 days". Indonesian has no
 * plural form and simply doesn't use the second kind.
 */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)(?:\|([^|}]*)\|([^}]*))?\}/g, (whole, key, one, many) => {
    if (!(key in vars)) return whole;
    if (one === undefined) return String(vars[key]);
    return Number(vars[key]) === 1 ? one : many;
  });
}

/** How long something has been waiting: "today" rather than "0 days". */
export const age = (days: number, dict: Dict) =>
  days > 0 ? fill(dict.common.nDays, { n: days }) : dict.common.today;
