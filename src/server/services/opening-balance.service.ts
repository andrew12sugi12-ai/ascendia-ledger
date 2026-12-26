import { JournalSourceType, Prisma } from "@/generated/prisma";
import { businessToday } from "@/lib/report-dates";
import { createJournalEntry, rewriteJournalEntry } from "@/server/services/journal.service";
import { isLocked } from "@/server/services/period.service";
import { POSTING_ACCOUNTS, postingAccounts } from "@/server/services/posting-accounts";

// What a customer already owed, or was already owed to a supplier, before this
// system was set up. The amount is kept on the customer or supplier and backed by
// an entry against owner's equity, so the two must always change together.

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
type Kind = "customer" | "supplier";

/** A positive amount raises the debt, a negative one lowers it. */
async function openingLines(tx: Tx, kind: Kind, amount: Decimal) {
  const account = await postingAccounts(tx);
  const control = account(kind === "customer" ? "receivable" : "payable");
  const value = amount.abs().toNumber();
  // Piutang grows on the debit side, hutang on the credit side.
  const controlIsDebit = (kind === "customer") === amount.greaterThan(0);
  const [debit, credit] = controlIsDebit
    ? [control, account("equity")]
    : [account("equity"), control];
  return [
    { accountId: debit, debit: value, credit: 0 },
    { accountId: credit, debit: 0, credit: value },
  ];
}

/** The memo that ties an opening-balance entry to its customer or supplier. */
export const openingMemo = (name: string) => `Opening balance — ${name}`;

export async function postOpeningBalance(
  tx: Tx,
  party: { kind: Kind; name: string; amount: Decimal },
  userId: string
) {
  if (party.amount.lessThanOrEqualTo(0)) return;
  await createJournalEntry(
    {
      date: businessToday(),
      memo: openingMemo(party.name),
      sourceType: JournalSourceType.MANUAL,
      createdById: userId,
      lines: await openingLines(tx, party.kind, party.amount),
    },
    tx
  );
}

/** The entry behind an opening balance, if there is no doubt which one it is. */
async function findOpeningEntry(tx: Tx, kind: Kind, name: string, amount: Decimal) {
  const code = POSTING_ACCOUNTS[kind === "customer" ? "receivable" : "payable"].code;
  const found = await tx.journalEntry.findMany({
    where: {
      sourceType: JournalSourceType.MANUAL,
      memo: openingMemo(name),
      lines: {
        some: { account: { code }, ...(kind === "customer" ? { debit: amount } : { credit: amount }) },
      },
    },
    take: 2,
  });
  return found.length === 1 ? found[0] : null;
}

/**
 * Follow a changed opening balance (or name). The original entry is corrected, so
 * the reports show the right opening. If its month is closed, or it can't be
 * found, the difference is posted today instead.
 */
export async function changeOpeningBalance(
  tx: Tx,
  kind: Kind,
  before: { name: string; amount: Decimal },
  after: { name: string; amount: Decimal },
  userId: string
) {
  const sameAmount = before.amount.equals(after.amount);
  if (sameAmount && (before.name === after.name || before.amount.isZero())) return;

  const entry = before.amount.greaterThan(0)
    ? await findOpeningEntry(tx, kind, before.name, before.amount)
    : null;
  if (sameAmount) {
    // Only the name changed: keep the entry findable. No figure moves.
    if (entry) {
      await tx.journalEntry.update({ where: { id: entry.id }, data: { memo: openingMemo(after.name) } });
    }
    return;
  }

  if (entry && !(await isLocked(entry.date, tx))) {
    if (after.amount.isZero()) {
      await tx.journalEntry.delete({ where: { id: entry.id } });
    } else {
      await rewriteJournalEntry(
        entry.id,
        {
          date: entry.date,
          memo: openingMemo(after.name),
          reference: entry.reference,
          sourceType: entry.sourceType,
          lines: await openingLines(tx, kind, after.amount),
        },
        tx
      );
    }
    return;
  }
  if (before.amount.isZero()) {
    await postOpeningBalance(tx, { kind, ...after }, userId);
    return;
  }
  await createJournalEntry(
    {
      date: businessToday(),
      memo: `Koreksi saldo awal ${after.name}`,
      sourceType: JournalSourceType.MANUAL,
      createdById: userId,
      lines: await openingLines(tx, kind, after.amount.minus(before.amount)),
    },
    tx
  );
}

/** Take the opening balance out of the books when its owner is deleted. */
export async function reverseOpeningBalance(
  tx: Tx,
  party: { kind: Kind; name: string; amount: Decimal },
  userId: string
) {
  if (party.amount.isZero()) return;
  await createJournalEntry(
    {
      date: businessToday(),
      memo: `${party.kind === "customer" ? "Hapus pelanggan" : "Hapus pemasok"} ${party.name}: pembatalan saldo awal`,
      sourceType: JournalSourceType.MANUAL,
      createdById: userId,
      lines: await openingLines(tx, party.kind, party.amount.negated()),
    },
    tx
  );
}
