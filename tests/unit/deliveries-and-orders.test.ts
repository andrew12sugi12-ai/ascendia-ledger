import { describe, expect, it } from "vitest";
import { deliveryProgress, fullyDelivered } from "@/lib/delivery";
import { arrivals, isAtPort, orderStatus, settleDeposit } from "@/lib/purchase-order";
import { dueDay, openMonths } from "@/lib/recurring";
import { purchaseOrderSchema } from "@/lib/validation/purchase-order";

const goods = (...all: [string, number][]) =>
  all.map(([productId, quantity]) => ({ productId, quantity }));

describe("an order sent in several trips", () => {
  const sold = goods(["a", 10], ["b", 4], ["a", 5]); // "a" is on two lines

  it("knows what is left, on its way and delivered", () => {
    const notes = [
      { status: "DELIVERED", lines: goods(["a", 6]) },
      { status: "DRAFT", lines: goods(["a", 4], ["b", 4]) },
      { status: "CANCELLED", lines: goods(["a", 9]) },
    ];
    expect(deliveryProgress(sold, notes)).toEqual([
      { productId: "a", quantity: 15, delivered: 6, onTheWay: 4, left: 5 },
      { productId: "b", quantity: 4, delivered: 0, onTheWay: 4, left: 0 },
    ]);
  });

  it("is only delivered once everything arrived", () => {
    const partly = [{ status: "DELIVERED", lines: goods(["a", 15]) }];
    expect(fullyDelivered(deliveryProgress(sold, partly))).toBe(false);
    const all = [...partly, { status: "DELIVERED", lines: goods(["b", 4]) }];
    expect(fullyDelivered(deliveryProgress(sold, all))).toBe(true);
  });
});

describe("an order to a supplier", () => {
  const ordered = goods(["a", 100], ["b", 10]);
  const after = (...purchases: ReturnType<typeof goods>[]) =>
    arrivals(ordered, purchases.map((lines) => ({ lines })));

  it("adds up what came in several shipments", () => {
    expect(after(goods(["a", 40]), goods(["a", 30], ["c", 5]))).toEqual([
      { productId: "a", ordered: 100, arrived: 70, left: 30 },
      { productId: "b", ordered: 10, arrived: 0, left: 10 },
    ]);
  });

  it("isn't complete when more came of one thing and nothing of another", () => {
    expect(orderStatus(after(goods(["a", 200])), false)).toBe("partly");
  });

  it("says where it stands", () => {
    expect(orderStatus(after(), false)).toBe("waiting");
    expect(orderStatus(after(), true)).toBe("cancelled");
    expect(orderStatus(after(goods(["a", 1])), true)).toBe("closed");
    expect(orderStatus(after(goods(["a", 100], ["b", 10])), false)).toBe("arrived");
    expect(orderStatus(after(goods(["a", 100], ["b", 10])), true)).toBe("arrived");
  });

  it("is in the port until that shipment reaches the warehouse", () => {
    const on = (day: string) => new Date(`2026-12-${day}`);
    expect(isAtPort(null, [])).toBe(false);
    expect(isAtPort(on("10"), [])).toBe(true);
    // An earlier shipment came before this one was in the port.
    expect(isAtPort(on("10"), [{ createdAt: on("05") }])).toBe(true);
    expect(isAtPort(on("10"), [{ createdAt: on("05") }, { createdAt: on("12") }])).toBe(false);
  });

  it("refuses the same product twice", () => {
    const line = { productId: "a", quantity: 1, unitCost: 1 };
    const order = { supplierId: "s", date: new Date("2026-12-01") };
    expect(purchaseOrderSchema.safeParse({ ...order, lines: [line] }).success).toBe(true);
    const twice = purchaseOrderSchema.safeParse({ ...order, lines: [line, line] });
    expect(twice.error?.issues[0].path).toEqual(["lines", 1, "productId"]);
  });
});

describe("a deposit", () => {
  const bills = [{ amount: 600 }, { amount: 500 }];

  it("pays the bills of its order, the oldest first", () => {
    expect(settleDeposit(800, bills, true)).toEqual({
      bills: [{ amount: 0 }, { amount: 300 }],
      held: 0,
      extra: 0,
    });
  });

  it("is kept for the goods still to come", () => {
    expect(settleDeposit(1000, [], true)).toEqual({ bills: [], held: 1000, extra: 0 });
    expect(settleDeposit(1000, [{ amount: 400 }], true)).toMatchObject({ held: 600, extra: 0 });
  });

  it("is an ordinary payment once nothing more comes", () => {
    expect(settleDeposit(1000, [{ amount: 400 }], false)).toMatchObject({ held: 0, extra: 600 });
  });
});

describe("a repeating expense", () => {
  it("is due on the last day of a month that is too short", () => {
    expect(dueDay("2027-01", 31)).toBe("2027-01-31");
    expect(dueDay("2027-02", 31)).toBe("2027-02-28");
    expect(dueDay("2028-02", 30)).toBe("2028-02-29");
    expect(dueDay("2027-04", 5)).toBe("2027-04-05");
  });

  it("waits for every month that wasn't recorded or skipped", () => {
    expect(openMonths("2026-11", ["2026-12"], "2027-02-01")).toEqual([
      "2026-11",
      "2027-01",
      "2027-02",
    ]);
    expect(openMonths("2027-03", [], "2027-02-28")).toEqual([]);
  });
});
