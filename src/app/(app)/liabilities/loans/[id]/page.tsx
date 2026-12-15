import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getLoan } from "@/server/services/loans.service";
import { listCashBankAccounts, listActiveAccounts } from "@/server/services/accounts.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { RecordPaymentButton } from "@/components/loans/record-payment";
import { LoanActions } from "@/components/loans/loan-actions";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function LoanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dict = await getDict();
  const t = dict.loans;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";

  const [loan, cashBank, accounts] = await Promise.all([getLoan(id), listCashBankAccounts(), listActiveAccounts()]);
  if (!loan) notFound();

  const cashBankAccounts = cashBank.map((a) => ({ id: a.id, code: a.code, name: a.name }));
  // Write-off offset: other income (default) or equity (shareholder forgiveness).
  const writeOffAccounts = accounts
    .filter((a) => a.type === "INCOME" || a.type === "EQUITY")
    .map((a) => ({ id: a.id, code: a.code, name: a.name }))
    .sort((a, b) => (a.code === "4920" ? -1 : b.code === "4920" ? 1 : a.code.localeCompare(b.code)));
  const now = new Date();

  const methodLabel: Record<string, string> = { FLAT: t.methodFlat, ANUITAS: t.methodAnuitas, EFEKTIF: t.methodEfektif };
  const freqLabel: Record<string, string> = { MONTHLY: t.freqMonthly, QUARTERLY: t.freqQuarterly, BULLET: t.freqBullet };
  const lenderLabel: Record<string, string> = {
    BANK: t.lenderBank, LEASING: t.lenderLeasing, SHAREHOLDER: t.lenderShareholder, AFFILIATE: t.lenderAffiliate, OTHER: t.lenderOther,
  };
  const statusLabel: Record<string, string> = {
    ACTIVE: t.statusActive, PAID_OFF: t.statusPaidOff, DEFAULTED: t.statusDefaulted, CANCELLED: t.statusCancelled, WRITTEN_OFF: t.statusWrittenOff,
  };
  const eventLabel: Record<string, string> = {
    PREPAYMENT: t.evPrepayment, PAYOFF: t.evPayoff, RATE_CHANGE: t.evRateChange, WRITE_OFF: t.evWriteOff,
  };

  const outstanding = loan.installments
    .filter((i) => i.status !== "PAID")
    .reduce((s, i) => s + Number(i.principalDue), 0);

  const facts: { label: string; value: string }[] = [
    { label: t.lenderType, value: lenderLabel[loan.lenderType] ?? loan.lenderType },
    { label: t.principal, value: formatIDR(Number(loan.principal)) },
    { label: t.outstanding, value: formatIDR(outstanding) },
    { label: t.annualRate, value: `${(Number(loan.annualInterestRate) * 100).toFixed(2)}% (${loan.rateType === "FIXED" ? t.rateFixed : t.rateFloating})` },
    { label: t.interestMethod, value: (methodLabel[loan.interestMethod] ?? "").split(" (")[0] },
    { label: t.frequency, value: freqLabel[loan.frequency] ?? loan.frequency },
    { label: t.loanAccount, value: `${loan.loanAccount.code} · ${loan.loanAccount.name}` },
    { label: t.interestAccount, value: `${loan.interestAccount.code} · ${loan.interestAccount.name}` },
  ];

  const totalInterest = loan.installments.reduce((s, i) => s + Number(i.interestDue), 0);
  const totalPayments = loan.installments.reduce((s, i) => s + Number(i.totalDue), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/liabilities/loans" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {t.backToLoans}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{loan.lenderName}</h1>
          {loan.reference && <p className="text-sm text-muted-foreground">{loan.reference}</p>}
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <Badge variant={loan.status === "ACTIVE" ? "secondary" : loan.status === "PAID_OFF" ? "outline" : "destructive"}>
            {statusLabel[loan.status] ?? loan.status}
          </Badge>
          {canManage && loan.status === "ACTIVE" && (
            <LoanActions
              loanId={loan.id}
              outstanding={Math.round(outstanding * 100) / 100}
              isBullet={loan.frequency === "BULLET"}
              cashBankAccounts={cashBankAccounts}
              writeOffAccounts={writeOffAccounts}
            />
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="rounded-lg border bg-card p-3">
            <p className="text-xs text-muted-foreground">{f.label}</p>
            <p className="mt-0.5 text-sm font-medium tabular-nums">{f.value}</p>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">{t.scheduleTitle}</h2>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">{t.colSeq}</TableHead>
                <TableHead>{t.colDueDate}</TableHead>
                <TableHead className="text-right">{t.colPrincipalDue}</TableHead>
                <TableHead className="text-right">{t.colInterestDue}</TableHead>
                <TableHead className="text-right">{t.colTotalDue}</TableHead>
                <TableHead>{t.colStatus}</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loan.installments.map((i) => {
                const isOverdue = i.status !== "PAID" && i.dueDate < now;
                return (
                  <TableRow key={i.id}>
                    <TableCell className="tabular-nums text-muted-foreground">{i.sequence}</TableCell>
                    <TableCell className="whitespace-nowrap">{i.dueDate.toLocaleDateString("id-ID")}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.principalDue))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(i.interestDue))}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatIDR(Number(i.totalDue))}</TableCell>
                    <TableCell>
                      {i.status === "PAID" ? (
                        <Badge variant="outline">{t.instPaid}</Badge>
                      ) : isOverdue ? (
                        <Badge variant="destructive">{t.instOverdue}</Badge>
                      ) : (
                        <Badge variant="secondary">{t.instPending}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {i.status === "PAID"
                        ? <span className="text-xs text-muted-foreground">{i.paidAt?.toLocaleDateString("id-ID")}</span>
                        : canManage && (
                            <RecordPaymentButton
                              installmentId={i.id}
                              sequence={i.sequence}
                              totalDue={Number(i.totalDue)}
                              cashBankAccounts={cashBankAccounts}
                            />
                          )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="text-right font-medium">{t.colTotalDue}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalInterest)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalPayments)}</TableCell>
                <TableCell colSpan={2} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>

      {loan.events.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">{t.eventsTitle}</h2>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.eventDate}</TableHead>
                  <TableHead>{t.eventType}</TableHead>
                  <TableHead className="text-right">{t.eventAmount}</TableHead>
                  <TableHead>{t.notes}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loan.events.map((ev) => (
                  <TableRow key={ev.id}>
                    <TableCell className="whitespace-nowrap">{ev.date.toLocaleDateString("id-ID")}</TableCell>
                    <TableCell>{eventLabel[ev.type] ?? ev.type}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {ev.type === "RATE_CHANGE"
                        ? `${(Number(ev.newRate) * 100).toFixed(2)}%`
                        : formatIDR(Number(ev.amount))}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">{ev.note || "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
