import type { Prisma } from "@/generated/prisma";

type Money = number | string | Prisma.Decimal | null | undefined;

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

const idrCompactFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  notation: "compact",
  maximumFractionDigits: 1,
});

// Compact currency (e.g. "Rp 12,5 jt") for headline KPI cards where big numbers
// would otherwise overflow the tile. Use formatIDR for exact figures in tables.
export function formatIDRCompact(amount: Money): string {
  if (amount === null || amount === undefined) return idrCompactFormatter.format(0);
  const num = typeof amount === "object" ? Number(amount.toString()) : Number(amount);
  return idrCompactFormatter.format(Number.isFinite(num) ? num : 0);
}

export function toNumber(amount: Money): number {
  if (amount === null || amount === undefined) return 0;
  const num = typeof amount === "object" ? Number(amount.toString()) : Number(amount);
  return Number.isFinite(num) ? num : 0;
}
