import Link from "next/link";
import { Users } from "lucide-react";
import { NewRunButton } from "@/components/payroll/new-run-button";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { monthName } from "@/lib/i18n/dates";
import { fill } from "@/lib/i18n/fill";
import { getDict, getLocale } from "@/lib/i18n/server";
import { listEmployees, listPayrollRuns } from "@/server/services/payroll.service";

export default async function PayrollPage() {
  const [dict, locale, runs, employees] = await Promise.all([
    getDict(),
    getLocale(),
    listPayrollRuns(),
    listEmployees(),
  ]);
  const t = dict.payroll;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <LinkButton href="/liabilities/employees" variant="outline">
            <Users /> {t.employeesTitle}
          </LinkButton>
          <NewRunButton employeeCount={employees.length} />
        </div>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.period}</TableHead>
            <TableHead className="hidden sm:table-cell">{t.payDate}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.pay}</TableHead>
            <TableHead className="text-right">{t.net}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/liabilities/payroll/${r.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {monthName(new Date(r.periodYear, r.periodMonth - 1, 1), locale)}
                  </Link>
                  {r.status === "DRAFT" && <Badge variant="secondary">{t.statusDraft}</Badge>}
                </div>
                <span className="block text-xs text-muted-foreground">
                  {fill(t.employeeCount, { n: r.employeeCount })}
                </span>
              </TableCell>
              <TableCell className="hidden sm:table-cell">
                {r.payDate.toLocaleDateString("id-ID")}
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {formatIDR(r.totalGross)}
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {formatIDR(r.totalNet)}
              </TableCell>
            </TableRow>
          ))}
          {runs.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={4}
                className="py-8 text-center whitespace-normal text-muted-foreground"
              >
                {employees.length === 0 ? t.noEmployeesHint : t.noRunsHint}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
