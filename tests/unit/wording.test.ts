import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it, expect } from "vitest";
import { auditSummary } from "@/lib/audit-detail";
import { dictionaries } from "@/lib/i18n/dictionaries";
import { TRANSLATED_MESSAGES } from "@/lib/i18n/validation";

// Every text a user can see must exist in both languages. These tests read the
// source, so a new message without a translation is caught here.

const filesIn = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "generated" ? [] : filesIn(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
const read = (dir: string) => filesIn(dir).map((path) => readFileSync(path, "utf8")).join("\n");

const { en, id } = dictionaries;
const texts = (part: object, path = ""): [string, string][] =>
  Object.entries(part).flatMap(([key, value]) =>
    typeof value === "string" ? [[path + key, value]] : texts(value, `${path}${key}.`)
  );
const placeholders = (text: string) =>
  [...new Set([...text.matchAll(/\{(\w+)[|}]/g)].map((m) => m[1]))].sort().join();

describe("dictionaries", () => {
  it("fill in the same values in both languages", () => {
    const other = new Map(texts(id));
    const wrong = texts(en).filter(([key, text]) => {
      const missing = placeholders(other.get(key) ?? "");
      // Indonesian has no plural form, so it may leave out a word but not a value.
      return missing !== placeholders(text);
    });
    expect(wrong.map(([key]) => key)).toEqual([]);
  });

  it("have no empty text", () => {
    expect([...texts(en), ...texts(id)].filter(([, t]) => !t.trim()).map(([k]) => k)).toEqual([]);
  });
});

describe("messages of the validation schemas", () => {
  it("all have an Indonesian version", () => {
    const source = read("src/lib/validation");
    // Sentences in quotes: a capital, a space, and not an import or a code.
    const messages = [...source.matchAll(/"([A-Z][^"\n]* [^"\n]*)"/g)].map((m) => m[1]);
    expect(messages.length).toBeGreaterThan(40);
    const missing = [...new Set(messages)].filter((m) => !TRANSLATED_MESSAGES.includes(m));
    expect(missing).toEqual([]);
  });
});

describe("audit log", () => {
  it("has a readable name for everything that is logged", () => {
    const source = read("src/server");
    const actions = [...source.matchAll(/logAudit\(([\s\S]*?),/g)].flatMap((m) =>
      [...m[1].matchAll(/"([A-Z][A-Z0-9_]+)"/g)].map((a) => a[1])
    );
    expect(actions.length).toBeGreaterThan(40);
    expect([...new Set(actions)].filter((a) => !(a in en.auditActions))).toEqual([]);
  });

  it("shows the details in words, without ids and lists", () => {
    const detail = { saleId: "x1", customer: "Toko Maju", totalAmount: "12000000", items: [1] };
    expect(auditSummary(JSON.stringify(detail))).toBe(
      "customer: Toko Maju · total amount: 12.000.000"
    );
    expect(auditSummary("plain words")).toBe("plain words");
  });
});
