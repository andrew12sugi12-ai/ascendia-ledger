import { businessDay } from "@/lib/report-dates";

export type Arrival = {
  /** Bought from a supplier, or sent back by a toko. */
  kind: "purchase" | "return";
  productId: string;
  sku: string;
  name: string;
  /** The supplier or the toko. */
  from: string;
  units: number;
  /** How many of the units can't be sold anymore. */
  damaged: number;
  receivedAt: Date;
};

type ArrivalRow = Omit<Arrival, "from" | "receivedAt"> & {
  key: string;
  /** YYYY-MM-DD */
  day: string;
  from: string[];
};

/**
 * One row per product per day, the newest day first and then the most units.
 * What tokos sent back stays apart from what was bought.
 */
export function arrivalsByDay(arrivals: Arrival[]) {
  const rows = new Map<string, ArrivalRow>();
  for (const { from, receivedAt, units, damaged, ...product } of arrivals) {
    if (units <= 0) continue;
    const day = businessDay(receivedAt);
    const key = `${day}-${product.kind}-${product.productId}`;
    const row = rows.get(key) ?? { ...product, key, day, units: 0, damaged: 0, from: [] };
    row.units += units;
    row.damaged += damaged;
    if (!row.from.includes(from)) row.from.push(from);
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.day.localeCompare(a.day) || b.units - a.units);
}
