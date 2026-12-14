import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listEmployees } from "@/server/services/payroll.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { EmployeeFormButton } from "@/components/payroll/employee-form";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function EmployeesPage() {
  const dict = await getDict();
  const t = dict.payroll;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";
  const employees = await listEmployees(true);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link href="/liabilities/payroll" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {t.backToPayroll}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{t.employeesTitle}</h1>
          <p className="text-sm text-muted-foreground">{t.employeesSubtitle}</p>
        </div>
        {canManage && <EmployeeFormButton />}
      </div>

      {employees.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="font-medium">{t.noEmployees}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.employeeName}</TableHead>
                <TableHead>{t.position}</TableHead>
                <TableHead className="text-right">{t.baseSalary}</TableHead>
                <TableHead>{t.status}</TableHead>
                {canManage && <TableHead className="text-right"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {employees.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.name}</TableCell>
                  <TableCell className="text-muted-foreground">{e.position || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(Number(e.baseSalary))}</TableCell>
                  <TableCell>
                    <Badge variant={e.active ? "secondary" : "outline"}>
                      {e.active ? t.activeEmployee : t.inactiveEmployee}
                    </Badge>
                  </TableCell>
                  {canManage && (
                    <TableCell className="text-right">
                      <EmployeeFormButton
                        employee={{
                          id: e.id,
                          name: e.name,
                          position: e.position,
                          baseSalary: Number(e.baseSalary),
                          active: e.active,
                          npwp: e.npwp,
                          notes: e.notes,
                        }}
                      />
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
