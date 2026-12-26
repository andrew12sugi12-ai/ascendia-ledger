import { notFound, redirect } from "next/navigation";
import { JournalEntryForm } from "@/components/journal-entries/journal-entry-form";
import { getDict } from "@/lib/i18n/server";
import { listActiveAccounts } from "@/server/services/accounts.service";
import { getJournalEntry, getJournalOrigin } from "@/server/services/journal.service";

export default async function EditJournalEntryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [dict, { id }, active] = await Promise.all([getDict(), params, listActiveAccounts()]);
  const entry = await getJournalEntry(id);
  if (!entry) notFound();
  // The entry's own page says where an automatic one can be changed.
  if ((await getJournalOrigin(entry)).kind !== "free") redirect(`/journal-entries/${id}`);

  // An account that was switched off since stays on the lines that use it.
  const accounts = new Map(
    [...active, ...entry.lines.map((l) => l.account)].map((a) => [
      a.id,
      { id: a.id, label: `${a.code} — ${a.name}` },
    ])
  );

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {dict.common.edit} — {dict.journal.entryTitle}
      </h1>
      <JournalEntryForm
        accounts={[...accounts.values()]}
        entry={{
          id,
          values: {
            date: entry.date,
            memo: entry.memo ?? "",
            reference: entry.reference ?? "",
            lines: entry.lines.map((l) => ({
              accountId: l.accountId,
              debit: Number(l.debit),
              credit: Number(l.credit),
              description: l.description ?? "",
            })),
          },
        }}
      />
    </div>
  );
}
