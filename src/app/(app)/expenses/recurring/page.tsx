import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { RecurringExpenseDialog } from "@/components/expenses/recurring";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import {
  deleteRecurringExpenseAction,
  setRecurringExpenseActiveAction,
} from "@/server/actions/recurring-expenses.actions";
import { accountOption, listCashBankAccounts } from "@/server/services/accounts.service";
import { listRecurringExpenses } from "@/server/services/recurring-expenses.service";

export default async function RecurringExpensesPage() {
  const [dict, expenses, cashBank] = await Promise.all([
    getDict(),
    listRecurringExpenses(),
    listCashBankAccounts(),
  ]);
  const t = dict.recurring;
  const accounts = cashBank.map(accountOption);
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <RecurringExpenseDialog accounts={accounts} />
      </div>
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.description}</TableHead>
            <TableHead>{t.when}</TableHead>
            <TableHead>{dict.common.status}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {expenses.map((e) => {
            const when =
              e.dayOfMonth === 31 ? t.lastDay : fill(t.everyMonth, { day: e.dayOfMonth });
            return (
              <TableRow key={e.id}>
                <TableCell className="whitespace-normal">
                  <p className="font-medium">{e.description}</p>
                  <p className="text-xs text-muted-foreground">
                    <span className="sm:hidden">{when} · </span>
                    {dict.expenses.categories[e.category]} · {e.account}
                  </p>
                </TableCell>
                <TableCell className="max-sm:hidden">{when}</TableCell>
                <TableCell className="max-sm:hidden">
                  <Badge variant={e.isActive ? "default" : "outline"}>
                    {e.isActive ? t.active : t.stopped}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:self-start">
                  {formatIDR(e.amount)}
                  {!e.isActive && (
                    <span className="block text-xs text-muted-foreground sm:hidden">
                      {t.stopped}
                    </span>
                  )}
                </TableCell>
                <TableCell className="max-sm:col-span-2">
                  <div className="flex flex-wrap gap-2 sm:justify-end">
                    <RecurringExpenseDialog
                      variant="outline"
                      size="sm"
                      accounts={
                        accounts.some((a) => a.id === e.accountId)
                          ? accounts
                          : [...accounts, { id: e.accountId, label: e.account }]
                      }
                      expense={{
                        id: e.id,
                        values: {
                          description: e.description,
                          amount: e.amount,
                          category: e.category,
                          paidFromAccountId: e.accountId,
                          firstDate: e.firstDate,
                        },
                      }}
                    />
                    <ConfirmButton
                      label={e.isActive ? t.stop : t.resume}
                      title={e.isActive ? t.stopTitle : t.resumeTitle}
                      description={e.description}
                      body={e.isActive ? t.stopBody : t.resumeBody}
                      done={dict.common.saved}
                      action={setRecurringExpenseActiveAction.bind(null, e.id, !e.isActive)}
                    />
                    <ConfirmDeleteButton
                      action={deleteRecurringExpenseAction.bind(null, e.id)}
                      description={e.description}
                      body={t.deleteBody}
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {expenses.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {t.none}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
