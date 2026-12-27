import { ConfirmButton } from "@/components/admin/confirm-button";
import { RecordRecurringExpense } from "@/components/expenses/recurring";
import type { Option } from "@/components/ui/option-select";
import { formatIDR } from "@/lib/currency";
import type { Dict, Locale } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { skipRecurringExpenseAction } from "@/server/actions/recurring-expenses.actions";
import type { listOpenExpenses } from "@/server/services/recurring-expenses.service";

/** The repeating expenses that wait to be checked and recorded. */
export function OpenExpenses({
  expenses,
  accounts,
  dict,
  locale,
}: {
  expenses: Awaited<ReturnType<typeof listOpenExpenses>>;
  accounts: Option[];
  dict: Dict;
  locale: Locale;
}) {
  const t = dict.recurring;
  const lang = locale === "id" ? "id-ID" : "en-GB";
  if (expenses.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <h2 className="font-medium">{t.openTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.openHelp}</p>
      </div>
      <ul className="divide-y border-t">
        {expenses.map((e) => {
          const month = e.due.toLocaleDateString(lang, { month: "long", year: "numeric" });
          const name = `${e.description}, ${month}`;
          const date = e.due.toLocaleDateString("id-ID");
          return (
            <li
              key={e.key}
              className="flex flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{name}</p>
                <p className={`text-sm ${e.isDue ? "text-warning" : "text-muted-foreground"}`}>
                  {fill(e.isDue ? t.dueSince : t.dueOn, { date })}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className="mr-auto font-medium tabular-nums sm:mr-2">
                  {formatIDR(e.amount)}
                </span>
                <RecordRecurringExpense
                  expenseId={e.id}
                  month={e.month}
                  accounts={
                    accounts.some((a) => a.id === e.accountId)
                      ? accounts
                      : [...accounts, { id: e.accountId, label: e.account }]
                  }
                  values={{
                    date: e.due,
                    description: name.slice(0, 300),
                    amount: e.amount,
                    category: e.category,
                    paidFromAccountId: e.accountId,
                  }}
                />
                <ConfirmButton
                  label={t.skip}
                  title={t.skipTitle}
                  description={name}
                  body={t.skipBody}
                  done={t.skipped}
                  action={skipRecurringExpenseAction.bind(null, e.id, e.month)}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
