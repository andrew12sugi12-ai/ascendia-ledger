import { getTrialBalance } from "@/server/services/reports.service";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { DateFilter } from "@/components/reports/date-filter";
import { PrintButton } from "@/components/reports/print-button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { reportDay } from "@/lib/report-dates";

export default async function TrialBalancePage({
  searchParams,
}: {
  searchParams: Promise<{ asOf?: string }>;
}) {
  const dict = await getDict();
  const params = await searchParams;
  const asOf = reportDay(params.asOf);

  const { rows, totalDebit, totalCredit, isBalanced } = await getTrialBalance(asOf.date);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.reports.trialBalanceTitle}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <DateFilter paramName="asOf" label={dict.reports.asOf} defaultValue={asOf.day} />
          <PrintButton />
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4">
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.code}</TableHead>
            <TableHead>{dict.common.account}</TableHead>
            <TableHead className="text-right">{dict.common.debit}</TableHead>
            <TableHead className="text-right">{dict.common.credit}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows
            .filter((r) => r.totalDebit !== 0 || r.totalCredit !== 0)
            .map((row) => (
              <TableRow key={row.accountId}>
                <TableCell className="font-mono max-sm:hidden">{row.code}</TableCell>
                <TableCell className="whitespace-normal max-sm:col-span-2">
                  <span className="mr-2 font-mono text-muted-foreground sm:hidden">{row.code}</span>
                  {row.name}
                </TableCell>
                <TableCell className="tabular-nums sm:text-right">
                  {row.totalDebit !== 0 && (
                    <>
                      <span className="mr-1.5 text-xs text-muted-foreground sm:hidden">
                        {dict.common.debit}
                      </span>
                      {formatIDR(row.totalDebit)}
                    </>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.totalCredit !== 0 && (
                    <>
                      <span className="mr-1.5 text-xs text-muted-foreground sm:hidden">
                        {dict.common.credit}
                      </span>
                      {formatIDR(row.totalCredit)}
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2} className="max-sm:col-span-2">
              {dict.common.total}
            </TableCell>
            <TableCell className="sm:text-right">{formatIDR(totalDebit)}</TableCell>
            <TableCell className="text-right">{formatIDR(totalCredit)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      </div>

      <span
        className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${
          isBalanced
            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            : "bg-red-500/10 text-red-600 dark:text-red-400"
        }`}
      >
        {isBalanced ? dict.reports.booksBalanced : dict.reports.booksNotBalanced}
      </span>
    </div>
  );
}
