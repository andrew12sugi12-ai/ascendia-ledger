import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getPayrollRun } from "@/server/services/payroll.service";
import { listCashBankAccounts } from "@/server/services/accounts.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { PayrollRunEditor } from "@/components/payroll/payroll-run-editor";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dict = await getDict();
  const t = dict.payroll;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";

  const [run, cashBank] = await Promise.all([getPayrollRun(id), listCashBankAccounts()]);
  if (!run) notFound();

  const monthName = new Date(run.periodYear, run.periodMonth - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  const isDraft = run.status === "DRAFT";

  const totals = run.items.reduce(
    (a, i) => ({
      gross: a.gross + Number(i.grossSalary) + Number(i.allowances) + Number(i.bonus),
      bpjs: a.bpjs + Number(i.deductionBpjs),
      pph21: a.pph21 + Number(i.deductionPph21),
      other: a.other + Number(i.deductionOther),
      net: a.net + Number(i.netPay),
    }),
    { gross: 0, bpjs: 0, pph21: 0, other: 0, net: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/liabilities/payroll" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {t.backToPayroll}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight capitalize">{monthName}</h1>
          <p className="text-sm text-muted-foreground">
            {t.payDate}: {run.payDate.toLocaleDateString("id-ID")}
            {run.reference ? ` · ${run.reference}` : ""}
          </p>
        </div>
        <Badge variant={run.status === "POSTED" ? "outline" : "secondary"}>
          {run.status === "POSTED" ? t.statusPosted : t.statusDraft}
        </Badge>
      </div>

      {isDraft && canManage ? (
        <PayrollRunEditor
          runId={run.id}
          cashBankAccounts={cashBank.map((a) => ({ id: a.id, code: a.code, name: a.name }))}
          initialItems={run.items.map((i) => ({
            employeeId: i.employeeId,
            employeeName: i.employeeName,
            position: i.position,
            grossSalary: Number(i.grossSalary),
            allowances: Number(i.allowances),
            bonus: Number(i.bonus),
            deductionBpjs: Number(i.deductionBpjs),
            deductionPph21: Number(i.deductionPph21),
            deductionOther: Number(i.deductionOther),
          }))}
        />
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.employeeName}</TableHead>
                  <TableHead className="text-right">{t.gross}</TableHead>
                  <TableHead className="text-right">{t.allowances}</TableHead>
                  <TableHead className="text-right">{t.bonus}</TableHead>
                  <TableHead className="text-right">{t.bpjs}</TableHead>
                  <TableHead className="text-right">{t.pph21}</TableHead>
                  <TableHead className="text-right">{t.otherDeduction}</TableHead>
                  <TableHead className="text-right">{t.net}</TableHead>
                  <TableHead className="text-right">{t.payslip}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {run.items.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">{i.employeeName}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.grossSalary))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.allowances))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.bonus))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.deductionBpjs))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.deductionPph21))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.deductionOther))}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatIDR(Number(i.netPay))}</TableCell>
                    <TableCell className="text-right">
                      <Link
                        href={`/liabilities/payroll/${id}/slip/${i.id}`}
                        className="text-sm text-foreground hover:underline"
                      >
                        {t.payslip}
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell className="font-medium">{dict.common.total}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totals.gross)}</TableCell>
                  <TableCell />
                  <TableCell />
                  <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totals.bpjs)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totals.pph21)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totals.other)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totals.net)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
          {run.status === "POSTED" && (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
              {run.cashAccount && <span>{t.payFrom}: {run.cashAccount.code} · {run.cashAccount.name}</span>}
              {run.journalEntryId && (
                <Link href={`/journal-entries/${run.journalEntryId}`} className="text-foreground hover:underline">
                  {t.viewJournal} →
                </Link>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
