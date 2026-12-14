import Link from "next/link";
import { Users } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listPayrollRuns, listEmployees } from "@/server/services/payroll.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { NewRunButton } from "@/components/payroll/new-run-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function PayrollPage() {
  const dict = await getDict();
  const t = dict.payroll;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";
  const [runs, activeEmployees] = await Promise.all([listPayrollRuns(), listEmployees(false)]);

  const monthName = (y: number, m: number) =>
    new Date(y, m - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <LinkButton href="/liabilities/employees" variant="outline">
            <Users className="size-4" /> {t.employeesTitle}
          </LinkButton>
          {canManage && <NewRunButton activeEmployeeCount={activeEmployees.length} />}
        </div>
      </div>

      {runs.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="font-medium">{t.noRuns}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeEmployees.length === 0 ? t.noEmployeesHint : t.noRunsHint}
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.period}</TableHead>
                <TableHead>{t.payDate}</TableHead>
                <TableHead className="text-center">{t.employees}</TableHead>
                <TableHead className="text-right">{t.totalGross}</TableHead>
                <TableHead className="text-right">{t.totalNet}</TableHead>
                <TableHead>{t.status}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">
                    <Link href={`/liabilities/payroll/${r.id}`} className="hover:underline capitalize">
                      {monthName(r.periodYear, r.periodMonth)}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{r.payDate.toLocaleDateString("id-ID")}</TableCell>
                  <TableCell className="text-center tabular-nums">{r.employeeCount}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(r.totalGross)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(r.totalNet)}</TableCell>
                  <TableCell>
                    <Badge variant={r.status === "POSTED" ? "outline" : "secondary"}>
                      {r.status === "POSTED" ? t.statusPosted : t.statusDraft}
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
