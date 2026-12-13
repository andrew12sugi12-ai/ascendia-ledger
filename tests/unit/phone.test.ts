import { describe, it, expect } from "vitest";
import { waPhone, waLink } from "@/lib/phone";

describe("waPhone — Indonesian number normalization", () => {
  it("converts a leading 0 to the 62 country code", () => {
    expect(waPhone("081234567890")).toBe("6281234567890");
  });

  it("keeps a number that already starts with 62", () => {
    expect(waPhone("6281234567890")).toBe("6281234567890");
  });

  it("prefixes 62 when the country code is missing entirely (8xx…)", () => {
    expect(waPhone("81234567890")).toBe("6281234567890");
  });

  it("strips spaces, dashes and a leading +", () => {
    expect(waPhone("+62 812-3456-7890")).toBe("6281234567890");
  });

  it("returns null for too-few digits", () => {
    expect(waPhone("0812")).toBeNull();
  });

  it("returns null for empty / nullish input", () => {
    expect(waPhone("")).toBeNull();
    expect(waPhone(null)).toBeNull();
    expect(waPhone(undefined)).toBeNull();
    expect(waPhone("   ")).toBeNull();
  });
});

describe("waLink — wa.me deep link", () => {
  it("builds a wa.me URL with a URL-encoded message", () => {
    expect(waLink("081234567890", "Halo pak")).toBe(
      "https://wa.me/6281234567890?text=Halo%20pak"
    );
  });

  it("returns null when the phone cannot be normalized", () => {
    expect(waLink("0812", "Halo")).toBeNull();
    expect(waLink(null, "Halo")).toBeNull();
  });
});
