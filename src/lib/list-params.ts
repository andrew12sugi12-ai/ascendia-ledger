// The filters of a list page live in its address, so that a filtered list can be
// bookmarked and the back button returns to it.

export const PAGE_SIZE = 50;

export type SearchParams = Record<string, string | string[] | undefined>;

/** A calendar day from the address, or undefined when it isn't one. */
export function dayParam(value: string | string[] | undefined): Date | undefined {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const day = new Date(value);
  return Number.isNaN(day.getTime()) ? undefined : day;
}

export type ListFilter = {
  q: string;
  status: string;
  /** The first and last day shown. */
  from?: Date;
  to?: Date;
  page: number;
};

export function readListFilter(params: SearchParams): ListFilter {
  const text = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim() : "";
  };
  return {
    q: text("q"),
    status: text("status"),
    from: dayParam(params.from),
    to: dayParam(params.to),
    page: Math.max(1, Math.trunc(Number(text("page"))) || 1),
  };
}

/** The days of a filter as a database condition, the last day included. */
export function betweenDays({ from, to }: Pick<ListFilter, "from" | "to">) {
  return {
    gte: from,
    lt: to && new Date(to.getTime() + 24 * 60 * 60 * 1000),
  };
}

/** "1.500.000" typed in the search box also finds a document of that amount. */
export function amountIn(q: string): number | undefined {
  const digits = q.replace(/^rp\s*/i, "").replace(/\./g, "");
  return /^\d{3,13}$/.test(digits) ? Number(digits) : undefined;
}
