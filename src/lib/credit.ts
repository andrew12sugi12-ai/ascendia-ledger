// The credit rules for a toko. The sale form and the server share them, so the
// warning on the screen and the refusal can never differ.

export type CreditReason = "CASH_ONLY" | "OVER_LIMIT" | "OVERDUE";

/** Where each reason's wording is, in the `credit` part of the dictionaries. */
export const CREDIT_REASON_TEXT = {
  CASH_ONLY: "reasonCashOnly",
  OVER_LIMIT: "reasonOverLimit",
  OVERDUE: "reasonOverdue",
} as const satisfies Record<CreditReason, string>;

export type CreditSnapshot = {
  creditLimit: number; // 0 = no limit set
  cashOnly: boolean;
  termDays: number;
  receivable: number; // owed right now
  pendingOrders: number; // credit orders waiting for approval: not owed yet
  hasOverdue: boolean;
};

/** Which rules a further credit charge (PPN included) would break. */
export function creditProblems(credit: CreditSnapshot, charge: number): CreditReason[] {
  const problems: CreditReason[] = [];
  if (credit.cashOnly) problems.push("CASH_ONLY");
  const debt = credit.receivable + credit.pendingOrders + charge;
  if (credit.creditLimit > 0 && debt > credit.creditLimit + 0.005) problems.push("OVER_LIMIT");
  if (credit.hasOverdue) problems.push("OVERDUE");
  return problems;
}
