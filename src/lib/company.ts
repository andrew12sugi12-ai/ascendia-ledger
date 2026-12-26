// ─────────────────────────────────────────────────────────────────────────
// Company tax identity — the single source of truth for how this business
// identifies itself to DJP (the tax office) on a Faktur Pajak, SPT, etc.
//
// It lives in code (not the database) because it almost never changes. To edit
// it — e.g. to fill in the NPWP — change the values here and redeploy. Later we
// can promote this to an editable Settings page if you want.
// ─────────────────────────────────────────────────────────────────────────

export const COMPANY_TAX = {
  /** Legal entity name as registered with DJP. */
  legalName: "PT Ascendia Agni Perkasa",

  /**
   * Company NPWP. TODO: fill this in (15-digit old format like
   * 01.234.567.8-901.000, or the 16-digit NPWP/NIK format). Leave "" until you
   * have it — PPN features will warn rather than issue an invalid faktur.
   */
  npwp: "",

  /**
   * Is the company a registered PKP (Pengusaha Kena Pajak)? Only a PKP charges
   * and reports PPN. If false, no output PPN is added to sales.
   */
  isPkp: true,

  /**
   * PPN mechanics (PMK 131/2024 jo. PMK 11/2025):
   *  - statutory rate is 12%
   *  - NON-luxury goods (bikes, spareparts) bear an EFFECTIVE 11% because the
   *    tax base is 11/12 of the price: 12% × (11/12) = 11%.
   * So for an ordinary sale: PPN = price × rate × dppFactor = price × 11%.
   */
  ppnRate: 0.12,
  ppnDppFactor: 11 / 12,
} as const;

/** What every invoice number starts with: AAP/2027/0001. */
export const INVOICE_PREFIX = "AAP";

/** Effective PPN rate for non-luxury goods (≈ 0.11). */
export const PPN_EFFECTIVE_RATE = COMPANY_TAX.ppnRate * COMPANY_TAX.ppnDppFactor;

/**
 * PPN owed on a net goods amount, rounded to whole rupiah. Effectively 11% of
 * the selling price (12% statutory × the 11/12 DPP factor). Returns 0 for a
 * non-positive amount.
 */
export function ppnOn(netAmount: number): number {
  if (!(netAmount > 0)) return 0;
  return Math.round(netAmount * PPN_EFFECTIVE_RATE);
}

/**
 * The faktur's "DPP Nilai Lain" — 11/12 of the selling price — shown on the tax
 * invoice. (PPN = 12% × this = ppnOn(net).) Rounded to whole rupiah.
 */
export function ppnDpp(netAmount: number): number {
  if (!(netAmount > 0)) return 0;
  return Math.round(netAmount * COMPANY_TAX.ppnDppFactor);
}

/**
 * Resolve a whole-nota discount (potongan) against a gross subtotal. Accepts
 * EITHER a percentage of the subtotal OR a fixed Rupiah amount; the percentage
 * wins when both are given. The result is rounded to whole rupiah and capped at
 * the subtotal (a discount can never exceed the goods value).
 */
export function resolveSaleDiscount(
  subtotal: number,
  input: { discountRatePct?: number | null; discountAmount?: number | null }
): { amount: number; ratePct: number | null } {
  const pct = input.discountRatePct;
  if (pct != null && pct > 0) {
    const amount = Math.max(0, Math.min(Math.round((subtotal * pct) / 100), subtotal));
    return { amount, ratePct: pct };
  }
  const amount = Math.max(0, Math.min(Math.round(input.discountAmount ?? 0), subtotal));
  return { amount, ratePct: null };
}

/**
 * The GL accounts PPN flows through (seeded in prisma/seed.ts). Referenced by
 * code so the posting logic never hard-codes a magic string:
 *  - masukan  (1300, asset)     — input VAT paid on purchases, claimable
 *  - keluaran (2210, liability) — output VAT collected on sales, owed
 *  - payable  (2220, liability) — net VAT settled to DJP each month
 */
export const PPN_ACCOUNTS = {
  masukan: "1300",
  keluaran: "2210",
  payable: "2220",
} as const;

/** The placeholder NPWP used on a faktur when the buyer has none. */
export const NPWP_NONE = "00.000.000.0-000.000";

/** Strip an NPWP down to digits only (how we store it). "" → null. */
export function normalizeNpwp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw.replace(/\D/g, "");
  return d.length ? d : null;
}

/**
 * A stored NPWP (digits) is valid only as the legacy 15-digit form or the
 * current 16-digit (NIK-based) form. Returns true for empty (NPWP is optional).
 */
export function isValidNpwp(raw: string | null | undefined): boolean {
  const d = normalizeNpwp(raw);
  if (!d) return true;
  return d.length === 15 || d.length === 16;
}

/** Pretty-print a 15-digit NPWP as 00.000.000.0-000.000; others returned as-is. */
export function formatNpwp(raw: string | null | undefined): string {
  const d = normalizeNpwp(raw);
  if (!d) return "";
  if (d.length === 15) {
    return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}.${d.slice(8, 9)}-${d.slice(9, 12)}.${d.slice(12, 15)}`;
  }
  return d;
}
