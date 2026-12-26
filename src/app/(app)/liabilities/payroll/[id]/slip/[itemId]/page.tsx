import { notFound } from "next/navigation";
import { getDict, getLocale } from "@/lib/i18n/server";
import { monthName } from "@/lib/i18n/dates";
import { getPayslip } from "@/server/services/payroll.service";
import { formatIDR } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import type { Locale } from "@/lib/i18n/dictionaries";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/reports/print-button";

const periodOf = (run: { periodYear: number; periodMonth: number }, locale: Locale) =>
  monthName(new Date(run.periodYear, run.periodMonth - 1, 1), locale);

const fileSafe = (s: string) => s.replace(/[^\w.-]+/g, "-");

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}) {
  const { itemId } = await params;
  const item = await getPayslip(itemId);
  if (!item) return { title: "Slip Gaji" };
  const period = periodOf(item.payrollRun, await getLocale());
  return { title: `SlipGaji-${fileSafe(item.employeeName)}-${fileSafe(period)}` };
}

export default async function PayslipPage({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}) {
  const { id, itemId } = await params;
  const [dict, locale, item] = await Promise.all([getDict(), getLocale(), getPayslip(itemId)]);
  const t = dict.payroll;
  // A draft can still change, so there is nothing to hand out yet.
  if (!item || item.payrollRunId !== id || item.payrollRun.status !== "POSTED") notFound();

  const gross = Number(item.grossSalary);
  const allowances = Number(item.allowances);
  const bonus = Number(item.bonus);
  const bpjs = Number(item.deductionBpjs);
  const pph21 = Number(item.deductionPph21);
  const other = Number(item.deductionOther);
  const net = Number(item.netPay);

  const totalEarnings = gross + allowances + bonus;
  const totalDeductions = bpjs + pph21 + other;
  const period = periodOf(item.payrollRun, locale);

  const earnings = [
    { label: t.gross, amount: gross },
    { label: t.allowances, amount: allowances },
    { label: t.bonus, amount: bonus },
  ].filter((r) => r.amount !== 0 || r.label === t.gross);

  const deductions = [
    { label: t.bpjs, amount: bpjs },
    { label: t.pph21, amount: pph21 },
    { label: t.otherDeduction, amount: other },
  ].filter((r) => r.amount !== 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <PrintButton />
      </div>

      <Letterhead
        companyName={dict.reports.companyName}
        address={dict.reports.companyAddress}
        phone={dict.reports.companyPhone}
        email={dict.reports.companyEmail}
        web={dict.reports.companyWeb}
      />

      <div className="flex items-start justify-between border-y py-3">
        <div>
          <p className="text-lg font-semibold">{t.payslip}</p>
          <p className="text-sm capitalize">
            {t.period}: {period}
          </p>
        </div>
        <div className="text-right text-sm">
          <p>
            {t.payDate}: {item.payrollRun.payDate.toLocaleDateString("id-ID")}
          </p>
          {item.payrollRun.reference && <p>{t.reference}: {item.payrollRun.reference}</p>}
        </div>
      </div>

      <div className="text-sm">
        <p className="font-medium">{item.employeeName}</p>
        {item.position && <p className="text-muted-foreground">{item.position}</p>}
        {item.employee?.npwp && <p className="text-muted-foreground">NPWP: {item.employee.npwp}</p>}
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {/* Earnings */}
        <div className="rounded-xl border">
          <div className="border-b bg-muted/40 px-4 py-2 text-sm font-medium">{t.earnings}</div>
          <table className="w-full text-sm">
            <tbody>
              {earnings.map((r) => (
                <tr key={r.label} className="border-b last:border-0">
                  <td className="px-4 py-1.5 text-muted-foreground">{r.label}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{formatIDR(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-medium">
                <td className="px-4 py-1.5">{t.totalEarnings}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{formatIDR(totalEarnings)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Deductions */}
        <div className="rounded-xl border">
          <div className="border-b bg-muted/40 px-4 py-2 text-sm font-medium">{t.deductions}</div>
          <table className="w-full text-sm">
            <tbody>
              {deductions.length === 0 && (
                <tr className="border-b last:border-0">
                  <td className="px-4 py-1.5 text-muted-foreground" colSpan={2}>
                    —
                  </td>
                </tr>
              )}
              {deductions.map((r) => (
                <tr key={r.label} className="border-b last:border-0">
                  <td className="px-4 py-1.5 text-muted-foreground">{r.label}</td>
                  <td className="px-4 py-1.5 text-right tabular-nums">{formatIDR(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t font-medium">
                <td className="px-4 py-1.5">{t.totalDeductions}</td>
                <td className="px-4 py-1.5 text-right tabular-nums">{formatIDR(totalDeductions)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between rounded-xl border-2 border-foreground/70 px-5 py-3">
        <span className="text-sm font-medium">{t.takeHome}</span>
        <span className="text-xl font-bold tabular-nums">{formatIDR(net)}</span>
      </div>
      <p className="text-sm">
        <span className="text-muted-foreground">Terbilang: </span>
        <span className="italic">{terbilangRupiah(net)}</span>
      </p>

      <div className="flex justify-between pt-10 text-sm">
        <div className="text-center">
          <p className="text-muted-foreground">{t.receivedBy}</p>
          <div className="mt-16 w-48 border-t pt-1">{item.employeeName}</div>
        </div>
        <div className="text-center">
          <p className="text-muted-foreground">{t.paidBy}</p>
          <div className="mt-16 w-48 border-t pt-1">{dict.reports.companyName}</div>
        </div>
      </div>
    </div>
  );
}
