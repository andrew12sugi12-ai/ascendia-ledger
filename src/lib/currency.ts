import type { Prisma } from "@/generated/prisma";

export type Money = number | string | Prisma.Decimal | null | undefined;

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatIDR(amount: Money): string {
  if (amount === null || amount === undefined) return idrFormatter.format(0);
  const num = typeof amount === "object" ? Number(amount.toString()) : Number(amount);
  return idrFormatter.format(Number.isFinite(num) ? num : 0);
}

/** A Rupiah amount the way the money field shows it: "1.250.000" or "1.250,75". */
export function formatAmount(amount: number): string {
  return amount.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

/**
 * What someone is typing into a money field, tidied up: thousands get their
 * dots, and the first comma starts the (at most two) decimals.
 */
export function tidyAmount(text: string): string {
  const [whole, ...rest] = text.split(",");
  const digits = whole.replace(/\D/g, "").slice(0, 15).replace(/^0+(?=\d)/, "");
  const grouped = digits.replace(/\B(?=(\d{3})+$)/g, ".");
  if (rest.length === 0) return grouped;
  return `${grouped || "0"},${rest.join("").replace(/\D/g, "").slice(0, 2)}`;
}

/** The number behind a tidied amount. */
export function parseAmount(tidied: string): number | undefined {
  if (tidied === "") return undefined;
  return Number(tidied.replace(/\./g, "").replace(",", "."));
}

/**
 * An amount pasted from elsewhere. Both "Rp 1.250.000,50" and "1,250,000.50" (an
 * English spreadsheet) are understood: the last separator is the decimal sign
 * when one or two digits follow it.
 */
export function parsePastedAmount(text: string): number | undefined {
  const at = Math.max(text.lastIndexOf(","), text.lastIndexOf("."));
  const decimals = at < 0 ? "" : text.slice(at + 1).replace(/\D/g, "");
  const isDecimal = decimals.length === 1 || decimals.length === 2;
  const whole = (isDecimal ? text.slice(0, at) : text).replace(/\D/g, "").slice(0, 15);
  if (!whole && !decimals) return undefined;
  return Number(`${whole || "0"}.${isDecimal ? decimals : "0"}`);
}

/** What someone is typing into a field for a quantity or a percentage: digits, dots and commas. */
export function tidyNumber(text: string): string {
  return text.replace(/[^\d.,]/g, "").replace(/^0+(?=\d)/, "");
}

/**
 * The number behind it. "2,5" and "2.5" are both two and a half, "1.500" is fifteen
 * hundred. When dots and commas are mixed, the last one starts the decimals.
 */
export function parseNumber(tidied: string): number | undefined {
  const plain = (text: string) => text.replace(/[.,]/g, "");
  const at = Math.max(tidied.lastIndexOf("."), tidied.lastIndexOf(","));
  const marks = tidied.replace(/\d/g, "");
  const isThousands =
    /^[1-9]\d{0,2}(\.\d{3})+$/.test(tidied) || (marks.length > 1 && new Set(marks).size === 1);
  const text =
    at < 0 || isThousands
      ? plain(tidied)
      : `${plain(tidied.slice(0, at)) || "0"}.${tidied.slice(at + 1)}`;
  return /\d/.test(tidied) ? Number(text) : undefined;
}

/** A quantity or a percentage the way its field shows it: "1500" or "2,5". */
export function formatNumber(value: number): string {
  return value.toLocaleString("id-ID", { useGrouping: false, maximumFractionDigits: 4 });
}

const SHORT_UNITS = {
  // Indonesian "M" is miliar (billion) but English readers see "million", so the
  // short form always follows the language the user picked.
  id: { words: ["ribu", "juta", "miliar"], tight: ["rb", "jt", "M"], decimal: "," },
  en: { words: ["k", "m", "bn"], tight: ["k", "m", "bn"], decimal: "." },
} as const;

// Shortened Rupiah for headline figures and chart axes, where the full number
// would not fit or would be hard to take in ("Rp 1,92 miliar"). `tight` drops
// the "Rp" and abbreviates the unit for axis ticks. Tables use formatIDR.
export function formatIDRShort(
  amount: Money,
  locale: "id" | "en" = "id",
  { tight = false }: { tight?: boolean } = {}
): string {
  const n = toNumber(amount);
  const abs = Math.abs(n);
  const units = SHORT_UNITS[locale];
  // Pick the unit after rounding, so 999.999 reads "1 juta" and not "1000 ribu".
  const tier = abs >= 999_950_000 ? 2 : abs >= 999_500 ? 1 : abs >= 1_000 ? 0 : -1;
  const digits = tier === 2 ? (tight ? 1 : 2) : tier === 1 ? 1 : 0;
  const scaled = tier < 0 ? Math.round(abs) : abs / 1000 ** (tier + 1);
  const text = String(Number(scaled.toFixed(digits))).replace(".", units.decimal);
  const names: readonly string[] = tight ? units.tight : units.words;
  const unit = tier < 0 ? "" : ` ${names[tier]}`;
  const sign = n < 0 && text !== "0" ? "-" : "";
  return `${sign}${tight ? "" : "Rp "}${text}${unit}`;
}

export function toNumber(amount: Money): number {
  if (amount === null || amount === undefined) return 0;
  const num = typeof amount === "object" ? Number(amount.toString()) : Number(amount);
  return Number.isFinite(num) ? num : 0;
}

/** A fraction as a percentage: 0.125 is "12,5%". */
export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;
}
