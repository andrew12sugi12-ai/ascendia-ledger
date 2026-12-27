import { describe, expect, it } from "vitest";
import { arrivalsByDay } from "@/lib/arrivals";

const row = (productId: string, units: number, receivedAt: string, from = "A", kind: "purchase" | "return" = "purchase") => ({
  kind,
  productId,
  sku: productId,
  name: productId,
  from,
  damaged: kind === "return" ? 1 : 0,
  units,
  receivedAt: new Date(receivedAt),
});

describe("what arrived lately", () => {
  it("adds up a product per day, newest day first", () => {
    const rows = arrivalsByDay([
      row("pedal", 10, "2026-12-26T03:00:00Z"),
      row("pedal", 5, "2026-12-26T05:00:00Z", "B"),
      row("sadel", 40, "2026-12-26T05:00:00Z"),
      row("pedal", 1, "2026-12-27T03:00:00Z"),
      row("grip", 0, "2026-12-27T03:00:00Z"),
    ]);
    expect(rows.map((r) => [r.day, r.productId, r.units])).toEqual([
      ["2026-12-27", "pedal", 1],
      ["2026-12-26", "sadel", 40],
      ["2026-12-26", "pedal", 15],
    ]);
    expect(rows[2].from).toEqual(["A", "B"]);
  });

  it("keeps returned goods apart from bought ones", () => {
    const rows = arrivalsByDay([
      row("pedal", 10, "2026-12-26T03:00:00Z"),
      row("pedal", 4, "2026-12-26T03:00:00Z", "Toko", "return"),
      row("pedal", 2, "2026-12-26T04:00:00Z", "Toko", "return"),
    ]);
    expect(rows.map((r) => [r.kind, r.units, r.damaged])).toEqual([
      ["purchase", 10, 0],
      ["return", 6, 2],
    ]);
  });

  it("goes by the day in Jakarta", () => {
    expect(arrivalsByDay([row("pedal", 1, "2026-12-26T18:00:00Z")])[0].day).toBe("2026-12-27");
  });
});
