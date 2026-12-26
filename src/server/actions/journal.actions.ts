"use server";

import { journalEntrySchema, type JournalEntryInput } from "@/lib/validation/journal";
import { mutate, requireAccounting, requireAdmin } from "@/server/action";
import { deleteJournalEntry } from "@/server/services/deletions.service";
import { createJournalEntry, updateJournalEntry } from "@/server/services/journal.service";

export async function createJournalEntryAction(input: JournalEntryInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await createJournalEntry({
      ...journalEntrySchema.parse(input),
      createdById: user.id,
    });
    return { id };
  });
}

export async function updateJournalEntryAction(id: string, input: JournalEntryInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await updateJournalEntry(id, journalEntrySchema.parse(input), user.id);
    return { id };
  });
}

export async function deleteJournalEntryAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await deleteJournalEntry(id, admin.id);
  });
}
