import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { BackLink } from "@/components/back-link";
import { Details } from "@/components/details";
import { LoanActions, RecordPaymentButton } from "@/components/loans/loan-actions";
import { LoanStatusBadge } from "@/components/loans/loan-status";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR, formatPercent } from "@/lib/currency";
import { isPastDue } from "@/lib/due";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { round2 } from "@/lib/loan-schedule";
import { undoLoanStepAction } from "@/server/actions/loans.actions";
import { accountOption, isCashBank, listActiveAccounts } from "@/server/services/accounts.service";
import { getLoan, lastLoanStep } from "@/server/services/loans.service";
import { isPostingAccount, POSTING_ACCOUNTS } from "@/server/services/posting-accounts";

const LIST = "/liabilities/loans";
const day = (date: Date) => date.toLocaleDateString("id-ID");

export default async function LoanDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, loan, accounts] = await Promise.all([getDict(), getLoan(id), listActiveAccounts()]);
  if (!loan) notFound();

  const t = dict.loans;
  const cashBank = accounts.filter(isCashBank).map(accountOption);
  // Debt that is forgiven is other income, or capital when the lender is the owner.
  const forgiven: string[] = [POSTING_ACCOUNTS.otherIncome.code, POSTING_ACCOUNTS.equity.code];
  const writeOffAccounts = accounts
    .filter((a) => a.type === "INCOME" || a.type === "EQUITY")
    .filter((a) => forgiven.includes(a.code) || !isPostingAccount(a.code))
    .sort((a, b) => Number(b.code === forgiven[0]) - Number(a.code === forgiven[0]))
    .map(accountOption);

  const rows = loan.installments.map((i) => ({
    ...i,
    paid: i.status === "PAID",
    principal: Number(i.principalDue),
    interest: Number(i.interestDue),
    total: Number(i.totalDue),
  }));
  const sum = (key: "principal" | "interest" | "total", of = rows) =>
    round2(of.reduce((s, i) => s + i[key], 0));
  const outstanding = sum(
    "principal",
    rows.filter((i) => !i.paid)
  );
  const account = (a: { code: string; name: string }) => `${a.code} — ${a.name}`;

  const last = lastLoanStep(loan);
  const lastText =
    last &&
    (last.type === "PAYMENT"
      ? `${fill(dict.loanSteps.PAYMENT, { n: last.payment.sequence })}: ${formatIDR(last.payment.totalDue)}`
      : `${dict.loanSteps[last.type]}, ${day(last.event.date)}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <BackLink href={LIST}>{t.backToLoans}</BackLink>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {loan.lenderName}
            <LoanStatusBadge status={loan.status} dict={dict} />
          </h1>
          {loan.reference && <p className="text-sm text-muted-foreground">{loan.reference}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {loan.status === "ACTIVE" && (
            <LoanActions
              loanId={loan.id}
              outstanding={outstanding}
              annualRate={Number(loan.annualInterestRate)}
              isBullet={loan.frequency === "BULLET"}
              accounts={cashBank}
              writeOffAccounts={writeOffAccounts}
            />
          )}
          {lastText ? (
            <ConfirmButton
              label={dict.undo.button}
              title={dict.undo.title}
              description={lastText}
              body={dict.undo.body}
              done={dict.undo.done}
              action={undoLoanStepAction.bind(null, loan.id)}
            />
          ) : (
            <ConfirmDeleteButton
              description={loan.lenderName}
              body={t.deleteBody}
              redirectTo={LIST}
              action={undoLoanStepAction.bind(null, loan.id)}
            />
          )}
        </div>
      </div>

      <Details
        rows={[
          [t.outstanding, formatIDR(outstanding)],
          [t.colPrincipal, formatIDR(loan.principal)],
          [
            t.rate,
            fill(t.rateSummary, {
              rate: formatPercent(Number(loan.annualInterestRate)),
              type: dict.rateTypes[loan.rateType].toLowerCase(),
            }),
          ],
          [t.interestMethod, dict.loanMethods[loan.interestMethod]],
          [t.frequency, dict.loanFrequencies[loan.frequency]],
          [t.lenderType, dict.lenderTypes[loan.lenderType]],
          [t.startDate, day(loan.startDate)],
          [t.disbursementAccount, account(loan.disbursementAccount)],
          [t.loanAccount, account(loan.loanAccount)],
          [t.interestAccount, account(loan.interestAccount)],
          [t.notes, loan.notes],
        ]}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t.scheduleTitle}</h2>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>{t.colDueDate}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.colPrincipal}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.colInterestDue}</TableHead>
              <TableHead className="text-right">{dict.common.total}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((i) => (
              <TableRow key={i.id}>
                <TableCell>
                  <span className="mr-2 text-muted-foreground tabular-nums">{i.sequence}.</span>
                  {day(i.dueDate)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(i.principal)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(i.interest)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatIDR(i.total)}
                  <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                    {t.colInterestDue} {formatIDR(i.interest)}
                  </span>
                </TableCell>
                <TableCell className="max-sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {i.paid ? (
                      <Badge variant="outline">
                        {i.paidAt ? fill(t.paidOn, { date: day(i.paidAt) }) : t.instPaid}
                      </Badge>
                    ) : (
                      <>
                        {isPastDue(i.dueDate) && (
                          <Badge variant="destructive">{t.instOverdue}</Badge>
                        )}
                        <RecordPaymentButton
                          installmentId={i.id}
                          sequence={i.sequence}
                          totalDue={i.total}
                          accounts={cashBank}
                        />
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="[&_td]:tabular-nums">
              <TableCell>{dict.common.total}</TableCell>
              <TableCell className="hidden text-right sm:table-cell">
                {formatIDR(sum("principal"))}
              </TableCell>
              <TableCell className="hidden text-right sm:table-cell">
                {formatIDR(sum("interest"))}
              </TableCell>
              <TableCell className="text-right">{formatIDR(sum("total"))}</TableCell>
              <TableCell className="max-sm:hidden" />
            </TableRow>
          </TableFooter>
        </Table>
      </section>

      {loan.events.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{t.eventsTitle}</h2>
          <Table>
            <TableBody>
              {loan.events.map((e) => (
                <TableRow key={e.id}>
                  <TableCell>{day(e.date)}</TableCell>
                  <TableCell className="whitespace-normal">
                    {dict.loanSteps[e.type]}
                    {e.note && (
                      <span className="block text-xs text-muted-foreground">{e.note}</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {e.type === "RATE_CHANGE"
                      ? formatPercent(Number(e.newRate))
                      : formatIDR(e.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
