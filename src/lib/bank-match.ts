// Pairs what the bank says with what is in the books, on one account.

/** Money in is positive, money out is negative, on both sides. */
export type Movement = { id: string; date: Date; amount: number };

/** Something is often written down a few days before or after the bank does it. */
export const MATCH_DAYS = 7;
/** A transfer fee that was taken off, or left out of the books. */
const FEE = 10_000;

const cents = (n: number) => Math.round(n * 100);
const daysApart = (a: Movement, b: Movement) =>
  Math.abs(a.date.getTime() - b.date.getTime()) / 86_400_000;

type Pair<L, E> = { line: L; entry: E };

/** Take the closest pairs first, each line and entry once. */
function closest<L extends Movement, E extends Movement>(
  lines: L[],
  entries: E[],
  distance: (line: L, entry: E) => number | null
): Pair<L, E>[] {
  const options = lines.flatMap((line, i) =>
    entries.flatMap((entry, j) => {
      if (daysApart(line, entry) > MATCH_DAYS) return [];
      const d = distance(line, entry);
      return d === null ? [] : [{ line, entry, d, i, j }];
    })
  );
  options.sort((a, b) => a.d - b.d || a.i - b.i || a.j - b.j);
  const used = new Set<string>();
  return options.flatMap(({ line, entry }) => {
    if (used.has(`l${line.id}`) || used.has(`e${entry.id}`)) return [];
    used.add(`l${line.id}`).add(`e${entry.id}`);
    return [{ line, entry }];
  });
}

const digits = (n: number) => String(Math.abs(cents(n))).split("").sort().join("");

/** Probably the same payment, typed wrong: a fee, swapped digits, or a zero too many. */
function looksAlike(a: number, b: number) {
  if (a > 0 !== b > 0) return false;
  const [x, y] = [Math.abs(cents(a)), Math.abs(cents(b))];
  const gap = Math.abs(x - y);
  if (gap <= cents(FEE) && gap * 10 <= Math.max(x, y)) return true;
  return digits(a) === digits(b) || x === y * 10 || y === x * 10;
}

/**
 * `pairs` have the same amount, on the same day or as close to it as possible.
 * `similar` are what is left on both sides and looks like the same payment with
 * a different amount. The rest was found on one side only.
 */
export function matchBank<L extends Movement, E extends Movement>(lines: L[], entries: E[]) {
  const pairs = closest(lines, entries, (l, e) =>
    cents(l.amount) === cents(e.amount) ? daysApart(l, e) : null
  );
  const left = <T extends Movement>(all: T[], taken: Movement[]) => {
    const ids = new Set(taken.map((t) => t.id));
    return all.filter((x) => !ids.has(x.id));
  };
  const openLines = left(lines, pairs.map((p) => p.line));
  const openEntries = left(entries, pairs.map((p) => p.entry));
  const similar = closest(openLines, openEntries, (l, e) =>
    looksAlike(l.amount, e.amount)
      ? daysApart(l, e) + Math.abs(l.amount - e.amount) / Math.max(Math.abs(l.amount), 1)
      : null
  );
  return {
    pairs,
    similar,
    onlyBank: left(openLines, similar.map((p) => p.line)),
    onlyBooks: left(openEntries, similar.map((p) => p.entry)),
  };
}

/**
 * Files that were uploaded one after another often cover the same days. How often
 * the same amount appears on a day is the truth, not how often it was uploaded.
 * Each list is one file, the first uploaded first; the result is oldest first.
 */
export function mergeStatements<L extends { date: Date; amount: number; description: string }>(
  files: L[][]
): L[] {
  const known = new Map<string, L[]>();
  for (const file of files) {
    const groups = new Map<string, L[]>();
    for (const line of file) {
      const key = `${line.date.getTime()}|${cents(line.amount)}`;
      groups.set(key, [...(groups.get(key) ?? []), line]);
    }
    for (const [key, lines] of groups) {
      const have = known.get(key) ?? [];
      const missing = lines.length - have.length;
      if (missing <= 0) continue;
      const words = have.map((l) => l.description);
      const isNew = (l: L) => {
        const at = words.indexOf(l.description);
        if (at !== -1) words.splice(at, 1);
        return at === -1;
      };
      const fresh = lines.filter(isNew);
      const others = lines.filter((l) => !fresh.includes(l));
      known.set(key, [...have, ...[...fresh, ...others].slice(0, missing)]);
    }
  }
  const place = new Map(files.flat().map((line, i) => [line, i]));
  return [...known.values()]
    .flat()
    .sort((a, b) => a.date.getTime() - b.date.getTime() || place.get(a)! - place.get(b)!);
}

const letters = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The one whose name is in the bank's description, when that is just one. */
export function findByName(list: { id: string; name: string }[], description: string) {
  const text = letters(description);
  const found = list.filter(({ name }) => {
    const known = letters(name.replace(/^(toko|tk|pt|cv|ud)\b\.?/i, ""));
    return known.length >= 5 && text.includes(known);
  });
  return found.length === 1 ? found[0].id : undefined;
}
