import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { ExpenseForm } from "@/components/expenses/expense-form";
import { MonthFilter } from "@/components/expenses/month-filter";
import { OpenExpenses } from "@/components/expenses/open-expenses";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { getDict, getLocale } from "@/lib/i18n/server";
import { monthRange } from "@/lib/report-dates";
import { deleteExpenseAction } from "@/server/actions/expenses.actions";
import { accountOption, listCashBankAccounts } from "@/server/services/accounts.service";
import { getBankPrefill } from "@/server/services/bank.service";
import { listExpenses } from "@/server/services/expenses.service";
import { listOpenExpenses } from "@/server/services/recurring-expenses.service";

export default async function ExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; bankLine?: string }>;
}) {
  const [dict, locale, params] = await Promise.all([getDict(), getLocale(), searchParams]);
  const t = dict.expenses;
  const { start, end } = monthRange(params.month);
  const [expenses, cashBank, bankLine, open] = await Promise.all([
    listExpenses(start, end),
    listCashBankAccounts(),
    getBankPrefill(params.bankLine),
    listOpenExpenses(),
  ]);
  const accounts = cashBank.map(accountOption);

  const totalByCategory = new Map<string, number>();
  for (const e of expenses) {
    totalByCategory.set(e.category, (totalByCategory.get(e.category) ?? 0) + e.amount);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton href="/expenses/recurring" variant="outline">
            {dict.recurring.title}
          </LinkButton>
          <MonthFilter defaultValue={monthRange().month} />
        </div>
      </div>

      <OpenExpenses expenses={open} accounts={accounts} dict={dict} locale={locale} />

      <ExpenseForm accounts={accounts} bankLine={bankLine} />

      <div className="flex flex-wrap gap-3 text-sm">
        {[...totalByCategory].map(([category, amount]) => (
          <div key={category} className="rounded-md border px-3 py-2">
            <span className="text-muted-foreground">{t.categories[category]}: </span>
            <span className="font-medium tabular-nums">{formatIDR(amount)}</span>
          </div>
        ))}
      </div>

      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{dict.common.description}</TableHead>
            <TableHead>{t.category}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead className="text-right">{dict.common.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {expenses.map((e) => {
            const date = e.date.toLocaleDateString("id-ID");
            return (
              <TableRow key={e.id}>
                <TableCell className="max-sm:hidden">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <p className="font-medium">{e.description}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="sm:hidden">
                      {date} · {t.categories[e.category]} ·{" "}
                    </span>
                    {e.paidFrom} · {e.createdBy}
                    {e.fromClaim && ` · ${t.fromClaim}`}
                  </p>
                </TableCell>
                <TableCell className="max-sm:hidden">
                  <Badge variant="secondary">{t.categories[e.category]}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:self-start">
                  {formatIDR(e.amount)}
                </TableCell>
                <TableCell className="max-sm:col-span-2">
                  <div className="flex items-center gap-2 sm:justify-end">
                    {/* The amount of a claim is what was approved: undo the approval to change it. */}
                    {!e.fromClaim && (
                      <LinkButton href={`/journal-entries/${e.id}/edit`} variant="outline" size="xs">
                        {dict.common.edit}
                      </LinkButton>
                    )}
                    <ConfirmDeleteButton
                      action={deleteExpenseAction.bind(null, e.id)}
                      description={`${e.description} — ${formatIDR(e.amount)}`}
                      body={e.fromClaim ? t.deleteClaimBody : undefined}
                      size="xs"
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {expenses.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {t.noExpenses}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {expenses.length > 0 && (
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3}>{dict.common.total}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatIDR(expenses.reduce((sum, e) => sum + e.amount, 0))}
              </TableCell>
              <TableCell className="max-sm:hidden" />
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
