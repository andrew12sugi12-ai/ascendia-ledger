import Link from "next/link";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listLoans } from "@/server/services/loans.service";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function LoansPage() {
  const dict = await getDict();
  const t = dict.loans;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";
  const loans = await listLoans();

  const statusLabel: Record<string, string> = {
    ACTIVE: t.statusActive,
    PAID_OFF: t.statusPaidOff,
    DEFAULTED: t.statusDefaulted,
    CANCELLED: t.statusCancelled,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        {canManage && <LinkButton href="/liabilities/loans/new">{t.newLoan}</LinkButton>}
      </div>

      {loans.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="font-medium">{t.empty}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.emptyHint}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.colLender}</TableHead>
                <TableHead className="text-right">{t.colPrincipal}</TableHead>
                <TableHead className="text-right">{t.colOutstanding}</TableHead>
                <TableHead className="text-center">{t.colProgress}</TableHead>
                <TableHead>{t.colNextDue}</TableHead>
                <TableHead>{t.colStatus}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loans.map((l) => (
                <TableRow key={l.id} className="cursor-pointer">
                  <TableCell>
                    <Link href={`/liabilities/loans/${l.id}`} className="block font-medium hover:underline">
                      {l.lenderName}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      {l.reference || ""} {(l.annualInterestRate * 100).toFixed(2)}%
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(l.principal)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(l.outstandingPrincipal)}</TableCell>
                  <TableCell className="text-center tabular-nums">
                    {l.paidCount} / {l.installmentCount}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {l.nextDueDate ? (
                      <span className="flex items-center gap-2">
                        {l.nextDueDate.toLocaleDateString("id-ID")}
                        {l.overdueCount > 0 && (
                          <Badge variant="destructive" className="text-[10px]">
                            {l.overdueCount} {t.overdueBadge}
                          </Badge>
                        )}
                      </span>
                    ) : (
                      "—"
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={l.status === "ACTIVE" ? "secondary" : l.status === "PAID_OFF" ? "outline" : "destructive"}>
                      {statusLabel[l.status] ?? l.status}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
