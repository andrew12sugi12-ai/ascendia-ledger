import { getPpnReport } from "@/server/services/reports.service";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { DateFilter } from "@/components/reports/date-filter";
import { PrintButton } from "@/components/reports/print-button";
import { reportToday, reportFirstOfMonth } from "@/lib/report-dates";

const todayISO = reportToday;
const firstOfMonthISO = reportFirstOfMonth;

function fmtDMY(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default async function PpnReportPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const dict = await getDict();
  const t = dict.reports;
  const params = await searchParams;
  const start = params.start ?? firstOfMonthISO();
  const end = params.end ?? todayISO();
  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T23:59:59`);

  const r = await getPpnReport(startDate, endDate);

  const payable = r.netPayable > 0.005;
  const refund = r.netPayable < -0.005;
  const verdictLabel = payable ? t.ppnKurangBayar : refund ? t.ppnLebihBayar : t.ppnNil;
  const verdictCls = payable
    ? "text-red-600 dark:text-red-400"
    : refund
      ? "text-emerald-600 dark:text-emerald-400"
      : "text-muted-foreground";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between no-print">
        <h1 className="text-2xl font-semibold tracking-tight">{t.ppnTitle}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <DateFilter paramName="start" label={t.from} defaultValue={firstOfMonthISO()} />
          <DateFilter paramName="end" label={t.to} defaultValue={todayISO()} />
          <PrintButton />
        </div>
      </div>

      <div className="mx-auto max-w-2xl rounded-xl border bg-card p-6">
        <div className="mb-4 border-b pb-3 text-center">
          <p className="text-base font-semibold">{t.companyName}</p>
          <p className="text-sm font-medium">{t.ppnTitle}</p>
          <p className="text-xs text-muted-foreground">
            {fmtDMY(start)} – {fmtDMY(end)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t.ppnSubtitle}</p>
        </div>

        <table className="w-full text-sm">
          <tbody>
            {/* Output VAT */}
            <tr>
              <td className="py-1.5">
                <div className="font-medium">{t.ppnOutput}</div>
                <div className="text-xs text-muted-foreground">{t.ppnOutputHint}</div>
              </td>
              <td className="py-1.5 text-right font-medium tabular-nums">{formatIDR(r.outputVat)}</td>
            </tr>
            {r.outputDebit > 0 && (
              <tr className="text-muted-foreground">
                <td className="py-0.5 pl-4 text-xs">{t.ppnLessReturns}</td>
                <td className="py-0.5 text-right text-xs tabular-nums">({formatIDR(r.outputDebit)})</td>
              </tr>
            )}

            {/* Input VAT */}
            <tr>
              <td className="py-1.5">
                <div className="font-medium">{t.ppnInput}</div>
                <div className="text-xs text-muted-foreground">{t.ppnInputHint}</div>
              </td>
              <td className="py-1.5 text-right font-medium tabular-nums">({formatIDR(r.inputVat)})</td>
            </tr>
            {r.inputCredit > 0 && (
              <tr className="text-muted-foreground">
                <td className="py-0.5 pl-4 text-xs">{t.ppnLessReturns}</td>
                <td className="py-0.5 text-right text-xs tabular-nums">{formatIDR(r.inputCredit)}</td>
              </tr>
            )}

            {/* Net */}
            <tr className="border-t-2 border-foreground/30">
              <td className="py-2.5">
                <div className="text-base font-semibold">{t.ppnNet}</div>
                <div className={`text-xs font-medium ${verdictCls}`}>{verdictLabel}</div>
              </td>
              <td className={`py-2.5 text-right text-base font-semibold tabular-nums ${verdictCls}`}>
                {formatIDR(Math.abs(r.netPayable))}
              </td>
            </tr>
          </tbody>
        </table>

        <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">{t.ppnNote}</p>
      </div>
    </div>
  );
}
