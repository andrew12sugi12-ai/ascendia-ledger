import { CREDIT_REASON_TEXT, type CreditReason } from "@/lib/credit";
import { dictionaries, type Locale } from "@/lib/i18n/dictionaries";

/**
 * An error the person using the app can act on, in both languages. Anything
 * else that gets thrown is a fault: it is logged, and the screen only says that
 * something went wrong.
 */
export class UserError extends Error {
  /** The same message in Indonesian (`message` is the English one). */
  readonly messageId: string;
  /** Lets the screen react to one particular error, e.g. ask for an override. */
  readonly code?: string;

  constructor(en: string, id: string, code?: string) {
    super(en);
    this.name = "UserError";
    this.messageId = id;
    this.code = code;
  }

  text(locale: Locale) {
    return locale === "id" ? this.messageId : this.message;
  }
}

export class UnbalancedEntryError extends UserError {
  constructor(totalDebit: number, totalCredit: number) {
    super(
      `Journal entry does not balance: debits ${totalDebit} vs credits ${totalCredit}`,
      `Jurnal tidak seimbang: debit ${totalDebit}, kredit ${totalCredit}`
    );
    this.name = "UnbalancedEntryError";
  }
}

export class InsufficientStockError extends UserError {
  constructor(productName: string, available: number, requested: number, reserved = 0) {
    super(
      `Not enough stock of ${productName}: ${available} available, ${requested} needed.` +
        (reserved > 0 ? ` Another ${reserved} are promised to orders waiting for approval.` : ""),
      `Stok ${productName} tidak cukup: tersedia ${available}, dibutuhkan ${requested}.` +
        (reserved > 0 ? ` ${reserved} unit lagi sudah dipesan order yang menunggu persetujuan.` : ""),
      "STOCK"
    );
    this.name = "InsufficientStockError";
  }
}

// Raised when a credit sale would breach a toko's credit controls (cash-only,
// over credit limit, or outstanding overdue bills) and no override was given.
export class CreditLimitError extends UserError {
  readonly reasons: CreditReason[];
  constructor(reasons: CreditReason[]) {
    const text = (locale: Locale) =>
      reasons.map((r) => dictionaries[locale].credit[CREDIT_REASON_TEXT[r]]).join(" ");
    super(text("en"), text("id"), "CREDIT");
    this.name = "CreditLimitError";
    this.reasons = reasons;
  }
}

/** A setup problem: the chart of accounts lacks an account the app posts to. */
export function missingAccount(...accounts: string[]) {
  const list = accounts.join(", ");
  return new UserError(
    `The chart of accounts is missing: ${list}. Ask an admin to restore it.`,
    `Akun ini tidak ada di daftar akun: ${list}. Minta admin mengembalikannya.`,
    "ACCOUNT"
  );
}
