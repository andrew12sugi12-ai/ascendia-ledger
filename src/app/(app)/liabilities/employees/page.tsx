import { BackLink } from "@/components/back-link";
import { EmployeeFormButton } from "@/components/payroll/employee-form";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { getDict } from "@/lib/i18n/server";
import { listEmployees } from "@/server/services/payroll.service";

export default async function EmployeesPage() {
  const [dict, employees] = await Promise.all([getDict(), listEmployees(true)]);
  const t = dict.payroll;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <BackLink href="/liabilities/payroll">{t.backToPayroll}</BackLink>
          <h1 className="text-2xl font-semibold tracking-tight">{t.employeesTitle}</h1>
          <p className="text-sm text-muted-foreground">{t.employeesSubtitle}</p>
        </div>
        <EmployeeFormButton />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="text-right">{t.gross}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {employees.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="whitespace-normal">
                <span className="mr-2 font-medium">{e.name}</span>
                {!e.active && <Badge variant="outline">{dict.common.inactive}</Badge>}
                <span className="block text-xs text-muted-foreground">{e.position}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(e.baseSalary)}</TableCell>
              <TableCell className="text-right">
                <EmployeeFormButton
                  employee={{
                    id: e.id,
                    values: {
                      name: e.name,
                      position: e.position ?? "",
                      baseSalary: Number(e.baseSalary),
                      active: e.active,
                      npwp: e.npwp ?? "",
                      notes: e.notes ?? "",
                    },
                  }}
                />
              </TableCell>
            </TableRow>
          ))}
          {employees.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                {t.noEmployees}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
