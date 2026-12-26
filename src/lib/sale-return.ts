import { ppnOn } from "@/lib/company";

// Shared by the return form and the server, so what the screen promises is what
// gets credited. Plain rupiah numbers, rounded to the cent.

const cents = (n: number) => Math.round(n * 100) / 100;

type Amounts = {
  /** The goods at their list price on the invoice, before the discount. */
  gross: number;
  /** The same goods after the invoice's discount. */
  net: number;
  ppn: number;
};

/**
 * What a customer gets back for returned goods: their share of what the invoice
 * really charged. Worked out over everything returned so far, so that several
 * small returns can never add up to more than the invoice.
 */
export function returnAmounts(sale: Amounts, prior: Amounts, gross: number) {
  const returned = prior.gross + gross;
  const netSoFar = sale.gross === 0 ? 0 : cents((sale.net * returned) / sale.gross);
  let ppnSoFar = 0;
  if (sale.ppn > 0) {
    ppnSoFar = netSoFar >= sale.net ? sale.ppn : Math.min(ppnOn(netSoFar), sale.ppn);
  }
  return {
    net: Math.max(cents(netSoFar - prior.net), 0),
    ppn: Math.max(cents(ppnSoFar - prior.ppn), 0),
  };
}
