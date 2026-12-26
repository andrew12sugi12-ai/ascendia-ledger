import { JournalEntryForm } from "@/components/journal-entries/journal-entry-form";
import { getDict } from "@/lib/i18n/server";
import { accountOption, listActiveAccounts } from "@/server/services/accounts.service";
import { getBankPrefill } from "@/server/services/bank.service";

export default async function NewJournalEntryPage({
  searchParams,
}: {
  searchParams: Promise<{ bankLine?: string }>;
}) {
  const [dict, accounts, params] = await Promise.all([
    getDict(),
    listActiveAccounts(),
    searchParams,
  ]);
  const bankLine = await getBankPrefill(params.bankLine);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.journal.newEntryTitle}</h1>
      <JournalEntryForm accounts={accounts.map(accountOption)} bankLine={bankLine} />
    </div>
  );
}
