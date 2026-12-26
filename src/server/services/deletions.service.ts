import { prisma } from "@/lib/prisma";
import {
  deleteFreeEntryTx,
  getEntryForChangeTx,
  getJournalOrigin,
  notFreeError,
} from "@/server/services/journal.service";

/**
 * Delete an entry somebody typed. An entry that belongs to a sale, a payment, a
 * payroll and so on is undone from that document, together with its other effects.
 */
export async function deleteJournalEntry(entryId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const entry = await getEntryForChangeTx(tx, entryId);
    const origin = await getJournalOrigin(entry, tx);
    if (origin.kind !== "free") throw notFreeError(origin.kind);
    await deleteFreeEntryTx(tx, entry, userId);
  });
}
