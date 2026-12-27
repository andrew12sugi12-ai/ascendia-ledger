import { describe, expect, it } from "vitest";
import { productClass } from "@/lib/inventory-scope";

const p = (category: string, parts = 0, usedIn = 0) =>
  productClass({ category, components: { length: parts }, usedInBikes: { length: usedIn } });

describe("productClass", () => {
  it("sorts products into bikes, spareparts and packaging", () => {
    expect([p("BICYCLE"), p("BICYCLE", 4), p("SPAREPART")]).toEqual(["BICYCLE", "BICYCLE", "SPAREPART"]);
    expect([p("PACKAGING"), p("PACKAGING", 0, 2)]).toEqual(["PACKAGING", "PACKAGING"]);
  });
  it("lists a bike's part nowhere, whatever its category says", () => {
    expect([p("COMPONENT"), p("COMPONENT", 0, 1), p("SPAREPART", 0, 1)]).toEqual([null, null, null]);
  });
});
