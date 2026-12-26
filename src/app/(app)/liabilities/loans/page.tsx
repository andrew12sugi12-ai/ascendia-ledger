import Link from "next/link";
import { LoanStatusBadge } from "@/components/loans/loan-status";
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
import { formatIDR, formatPercent } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { listLoans } from "@/server/services/loans.service";

export default async function LoansPage() {
  const [dict, loans] = await Promise.all([getDict(), listLoans()]);
  const t = dict.loans;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <LinkButton href="/liabilities/loans/new">{t.newLoan}</LinkButton>
      </div>

      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{t.lenderName}</TableHead>
            <TableHead className="text-right">{t.outstanding}</TableHead>
            <TableHead>{t.colNextDue}</TableHead>
            <TableHead>{dict.common.status}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loans.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="whitespace-normal">
                <Link
                  href={`/liabilities/loans/${l.id}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {l.lenderName}
                </Link>
                <span className="block text-xs text-muted-foreground">
                  {[l.reference, formatPercent(l.annualInterestRate)].filter(Boolean).join(" · ")}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatIDR(l.outstandingPrincipal)}
                <span className="block text-xs text-muted-foreground">
                  {t.colPrincipal} {formatIDR(l.principal)}
                </span>
              </TableCell>
              <TableCell>
                {l.nextDueDate?.toLocaleDateString("id-ID") ?? "—"}
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {l.paidCount} / {l.installmentCount} {t.colProgress.toLowerCase()}
                </span>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap gap-1">
                  <LoanStatusBadge status={l.status} dict={dict} />
                  {l.overdueCount > 0 && (
                    <Badge variant="destructive">
                      {fill(t.overdueCount, { n: l.overdueCount })}
                    </Badge>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {loans.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                {t.empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
