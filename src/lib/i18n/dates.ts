import type { Locale } from "./dictionaries";

/** A month in the reader's language: "Desember 2026". */
export function monthName(date: Date, locale: Locale, month: "long" | "short" = "long") {
  return date.toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", { month, year: "numeric" });
}
