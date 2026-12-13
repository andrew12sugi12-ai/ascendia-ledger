import { describe, it, expect, vi, beforeEach } from "vitest";

// createJournalEntry calls assertPeriodOpen (a DB read) before it validates.
// Stub it so these tests stay pure and exercise only the double-entry rules.
vi.mock("@/server/services/period.service", () => ({
  assertPeriodOpen: vi.fn().mockResolvedValue(undefined),
}));

import { createJournalEntry } from "@/server/services/journal.service";
import { UnbalancedEntryError } from "@/server/errors";

// A fake Prisma client: records what journalEntry.create was called with and
// returns a canned row. If validation rejects first, create is never called.
function makeFakeDb() {
  const create = vi.fn(async (args: unknown) => ({ id: "je_test", ...(args as object) }));
  return { db: { journalEntry: { create } } as never, create };
}

const base = {
  date: new Date("2026-01-15"),
  createdById: "user_1",
  memo: "test",
};

describe("createJournalEntry — double-entry invariants", () => {
  beforeEach(() => vi.clearAllMocks());

  it("accepts a balanced two-line entry and writes it", async () => {
    const { db, create } = makeFakeDb();
    await createJournalEntry(
      {
        ...base,
        lines: [
          { accountId: "cash", debit: 1000, credit: 0 },
          { accountId: "revenue", debit: 0, credit: 1000 },
        ],
      },
      db
    );
    expect(create).toHaveBeenCalledOnce();
  });

  it("rejects an entry with fewer than two lines", async () => {
    const { db, create } = makeFakeDb();
    await expect(
      createJournalEntry(
        { ...base, lines: [{ accountId: "cash", debit: 1000, credit: 0 }] },
        db
      )
    ).rejects.toThrow(/at least two lines/i);
    expect(create).not.toHaveBeenCalled(); // never reached the DB
  });

  it("rejects a line that has both a debit and a credit", async () => {
    const { db, create } = makeFakeDb();
    await expect(
      createJournalEntry(
        {
          ...base,
          lines: [
            { accountId: "a", debit: 500, credit: 500 },
            { accountId: "b", debit: 0, credit: 0 },
          ],
        },
        db
      )
    ).rejects.toThrow(/exactly one of debit or credit/i);
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects a line that has neither a debit nor a credit", async () => {
    const { db } = makeFakeDb();
    await expect(
      createJournalEntry(
        {
          ...base,
          lines: [
            { accountId: "a", debit: 100, credit: 0 },
            { accountId: "b", debit: 0, credit: 0 },
          ],
        },
        db
      )
    ).rejects.toThrow(/exactly one of debit or credit/i);
  });

  it("rejects when debits do not equal credits", async () => {
    const { db, create } = makeFakeDb();
    await expect(
      createJournalEntry(
        {
          ...base,
          lines: [
            { accountId: "cash", debit: 1000, credit: 0 },
            { accountId: "revenue", debit: 0, credit: 900 },
          ],
        },
        db
      )
    ).rejects.toBeInstanceOf(UnbalancedEntryError);
    expect(create).not.toHaveBeenCalled();
  });

  it("tolerates sub-cent rounding within the 0.005 threshold", async () => {
    const { db, create } = makeFakeDb();
    await createJournalEntry(
      {
        ...base,
        lines: [
          { accountId: "cash", debit: 1000.004, credit: 0 },
          { accountId: "revenue", debit: 0, credit: 1000 },
        ],
      },
      db
    );
    expect(create).toHaveBeenCalledOnce();
  });

  it("balances a multi-line (split) entry", async () => {
    const { db, create } = makeFakeDb();
    await createJournalEntry(
      {
        ...base,
        lines: [
          { accountId: "ar", debit: 1110, credit: 0 },
          { accountId: "revenue", debit: 0, credit: 1000 },
          { accountId: "tax", debit: 0, credit: 110 },
        ],
      },
      db
    );
    expect(create).toHaveBeenCalledOnce();
  });
});
