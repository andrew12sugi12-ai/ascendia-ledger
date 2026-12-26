import { DateFilter } from "@/components/reports/date-filter";
import { ExcelButton } from "@/components/reports/excel-button";
import { PrintButton } from "@/components/reports/print-button";
import { SalesFigures } from "@/components/reports/sales-figures";
import { getDict } from "@/lib/i18n/server";
import { reportDate, reportRange } from "@/lib/report-dates";
import { getAnalytics } from "@/server/services/analytics.service";

/** The sales figures of one month, to print or download. */
export default async function PerformanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const t = dict.reports;
  const { start, end, startDate, endDate } = reportRange(params.start, params.end);
  const data = await getAnalytics(startDate, endDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-2xl font-semibold tracking-tight">{t.performanceTitle}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <DateFilter paramName="start" label={t.from} defaultValue={start} />
          <DateFilter paramName="end" label={t.to} defaultValue={end} />
          <ExcelButton href={`/api/reports/export?type=performance&start=${start}&end=${end}`} />
          <PrintButton />
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 text-center">
        <p className="text-base font-semibold">{t.companyName}</p>
        <p className="text-sm font-medium">{t.performanceTitle}</p>
        <p className="text-xs text-muted-foreground">
          {reportDate(start)} – {reportDate(end)}
        </p>
      </div>

      <SalesFigures data={data} dict={dict} />
    </div>
  );
}
