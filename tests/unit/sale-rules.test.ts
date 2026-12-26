import { describe, it, expect } from "vitest";
import { creditProblems } from "@/lib/credit";
import { returnAmounts } from "@/lib/sale-return";
import { openDocuments } from "@/server/services/balances.service";

const NONE = { gross: 0, net: 0, ppn: 0 };

describe("returnAmounts: what a toko gets back", () => {
  // 1.000.000 of goods, 10% nota discount, 11% PPN.
  const sale = { gross: 1_000_000, net: 900_000, ppn: 99_000 };

  it("credits what was paid, not the list price", () => {
    expect(returnAmounts(sale, NONE, 500_000)).toEqual({ net: 450_000, ppn: 49_500 });
  });

  it("gives back exactly the invoice when everything comes back", () => {
    expect(returnAmounts(sale, NONE, 1_000_000)).toEqual({ net: 900_000, ppn: 99_000 });
  });

  it("never adds up to more than the invoice over many small returns", () => {
    const odd = { gross: 100, net: 33.34, ppn: 3.67 };
    const sum = { ...NONE };
    for (let i = 0; i < 100; i++) {
      const back = returnAmounts(odd, sum, 1);
      sum.gross += 1;
      sum.net = Math.round((sum.net + back.net) * 100) / 100;
      sum.ppn = Math.round((sum.ppn + back.ppn) * 100) / 100;
    }
    expect(sum).toEqual({ gross: 100, net: 33.34, ppn: 3.67 });
  });

  it("handles goods that were given for free", () => {
    expect(returnAmounts({ gross: 0, net: 0, ppn: 0 }, NONE, 0)).toEqual({ net: 0, ppn: 0 });
  });
});

describe("creditProblems", () => {
  const toko = {
    creditLimit: 10_000_000,
    cashOnly: false,
    termDays: 30,
    receivable: 6_000_000,
    pendingOrders: 1_000_000,
    hasOverdue: false,
  };
  it("counts orders that wait for approval towards the limit", () => {
    expect(creditProblems(toko, 3_000_000)).toEqual([]);
    expect(creditProblems(toko, 3_000_001)).toEqual(["OVER_LIMIT"]);
  });
  it("reads a limit of 0 as no limit", () => {
    expect(creditProblems({ ...toko, creditLimit: 0 }, 1e12)).toEqual([]);
  });
  it("names every rule that is broken", () => {
    expect(creditProblems({ ...toko, cashOnly: true, hasOverdue: true }, 9e6)).toEqual([
      "CASH_ONLY",
      "OVER_LIMIT",
      "OVERDUE",
    ]);
  });
});

describe("openDocuments", () => {
  const doc = (id: string | null, day: number, amount: number) => ({
    id,
    date: new Date(2026, 0, day),
    due: id ? new Date(2026, 0, day) : null,
    amount,
  });
  it("settles the opening balance and the oldest invoices first", () => {
    const debits = [doc("b", 20, 200), doc(null, 1, 100), doc("a", 10, 300)] as never;
    const open = openDocuments([{ debits, credit: 250 }], new Date(2026, 0, 15));
    expect(Object.fromEntries(open)).toEqual({
      a: { open: 150, daysLate: 5 },
      b: { open: 200, daysLate: 0 },
    });
  });
});
