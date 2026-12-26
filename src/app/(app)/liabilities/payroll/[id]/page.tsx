import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { BackLink } from "@/components/back-link";
import { Details } from "@/components/details";
import { PayrollRunEditor } from "@/components/payroll/payroll-run-editor";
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
import { monthName } from "@/lib/i18n/dates";
import { getDict, getLocale } from "@/lib/i18n/server";
import { deletePayrollRunAction, reopenPayrollRunAction } from "@/server/actions/payroll.actions";
import { accountOption, listCashBankAccounts } from "@/server/services/accounts.service";
import { getPayrollRun } from "@/server/services/payroll.service";

const LIST = "/liabilities/payroll";

export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, locale, run, cashBank] = await Promise.all([
    getDict(),
    getLocale(),
    getPayrollRun(id),
    listCashBankAccounts(),
  ]);
  if (!run) notFound();

  const t = dict.payroll;
  const period = monthName(new Date(run.periodYear, run.periodMonth - 1, 1), locale);
  const items = run.items.map((i) => ({
    id: i.id,
    employeeId: i.employeeId,
    employeeName: i.employeeName,
    position: i.position,
    grossSalary: Number(i.grossSalary),
    allowances: Number(i.allowances),
    bonus: Number(i.bonus),
    deductionBpjs: Number(i.deductionBpjs),
    deductionPph21: Number(i.deductionPph21),
    deductionOther: Number(i.deductionOther),
    net: Number(i.netPay),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
        <div>
          <BackLink href={LIST}>{t.backToPayroll}</BackLink>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {period}
            <Badge variant={run.status === "POSTED" ? "outline" : "secondary"}>
              {run.status === "POSTED" ? t.statusPosted : t.statusDraft}
            </Badge>
          </h1>
        </div>
        {run.status === "POSTED" ? (
          <div className="flex flex-wrap gap-2">
            {run.journalEntryId && (
              <LinkButton size="sm" variant="outline" href={`/journal-entries/${run.journalEntryId}`}>
                {t.viewJournal}
              </LinkButton>
            )}
            <ConfirmButton
              label={t.reopen}
              title={t.reopenTitle}
              description={period}
              body={t.reopenBody}
              done={t.reopened}
              action={reopenPayrollRunAction.bind(null, run.id)}
            />
          </div>
        ) : (
          <ConfirmDeleteButton
            description={period}
            body={t.deleteBody}
            redirectTo={LIST}
            action={deletePayrollRunAction.bind(null, run.id)}
          />
        )}
      </div>

      <Details
        rows={[
          [t.payDate, run.payDate.toLocaleDateString("id-ID")],
          [t.reference, run.reference],
          [
            t.payFrom,
            run.status === "POSTED" &&
              run.cashAccount &&
              `${run.cashAccount.code} — ${run.cashAccount.name}`,
          ],
        ]}
      />

      {run.status === "DRAFT" ? (
        <PayrollRunEditor
          runId={run.id}
          items={items}
          accounts={cashBank.map(accountOption)}
        />
      ) : (
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>{t.employeeName}</TableHead>
              <TableHead className="text-right">{t.pay}</TableHead>
              <TableHead className="text-right">{t.deductions}</TableHead>
              <TableHead className="text-right">{t.net}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((i) => (
              <TableRow key={i.id}>
                <TableCell className="align-top whitespace-normal">
                  <span className="font-medium">{i.employeeName}</span>
                  <span className="block text-xs text-muted-foreground">{i.position}</span>
                </TableCell>
                <Amounts
                  className="max-sm:order-3"
                  parts={[
                    [t.gross, i.grossSalary],
                    [t.allowances, i.allowances],
                    [t.bonus, i.bonus],
                  ]}
                />
                <Amounts
                  className="max-sm:order-4"
                  parts={[
                    [t.bpjs, i.deductionBpjs],
                    [t.pph21, i.deductionPph21],
                    [t.otherDeduction, i.deductionOther],
                  ]}
                />
                <TableCell className="text-right align-top font-medium tabular-nums">
                  {formatIDR(i.net)}
                </TableCell>
                <TableCell className="text-right align-top max-sm:order-5 max-sm:col-span-2">
                  <Link
                    href={`${LIST}/${run.id}/slip/${i.id}`}
                    className="underline underline-offset-2"
                  >
                    {t.payslip}
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>{dict.common.total}</TableCell>
              <TableCell className="text-right tabular-nums max-sm:hidden">
                {formatIDR(
                  items.reduce((sum, i) => sum + i.grossSalary + i.allowances + i.bonus, 0)
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums max-sm:hidden">
                {formatIDR(
                  items.reduce(
                    (sum, i) => sum + i.deductionBpjs + i.deductionPph21 + i.deductionOther,
                    0
                  )
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatIDR(items.reduce((sum, i) => sum + i.net, 0))}
              </TableCell>
              <TableCell className="max-sm:hidden" />
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </div>
  );
}

/** A total, with what it is made of underneath. */
function Amounts({
  parts,
  className,
}: {
  parts: [label: string, amount: number][];
  className: string;
}) {
  const given = parts.filter(([, amount]) => amount !== 0);
  return (
    <TableCell
      className={`align-top tabular-nums max-sm:col-span-2 sm:text-right ${given.length === 0 ? "max-sm:hidden" : ""} ${className}`}
    >
      <span className="max-sm:hidden">
        {given.length === 0 ? "—" : formatIDR(given.reduce((sum, [, amount]) => sum + amount, 0))}
      </span>
      {given.map(([label, amount]) => (
        <span key={label} className="block text-xs text-muted-foreground">
          {label} {formatIDR(amount)}
        </span>
      ))}
    </TableCell>
  );
}
