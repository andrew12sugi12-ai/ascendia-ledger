import { JournalEntryForm } from "@/components/journal-entries/journal-entry-form";
import { getDict } from "@/lib/i18n/server";
import { accountOption, listActiveAccounts } from "@/server/services/accounts.service";

export default async function NewJournalEntryPage() {
  const [dict, accounts] = await Promise.all([getDict(), listActiveAccounts()]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.journal.newEntryTitle}</h1>
      <JournalEntryForm
        accounts={accounts.map(accountOption)}
      />
    </div>
  );
}
