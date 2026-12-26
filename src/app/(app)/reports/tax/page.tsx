import Link from "next/link";
import {
  getPpnReport,
  getPpnOutputDetail,
  getPpnInputDetail,
  type FakturRow,
} from "@/server/services/reports.service";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { DateFilter } from "@/components/reports/date-filter";
import { PrintButton } from "@/components/reports/print-button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { reportDate, reportRange } from "@/lib/report-dates";

type ReportsDict = Awaited<ReturnType<typeof getDict>>["reports"];

type View = "masa" | "tahunan";

export default async function TaxReportPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; start?: string; end?: string }>;
}) {
  const dict = await getDict();
  const t = dict.reports;
  const params = await searchParams;
  const view: View = params.view === "tahunan" ? "tahunan" : "masa";
  const range = reportRange(params.start, params.end);

  const tabCls = (active: boolean) =>
    `rounded-md px-4 py-2 text-sm font-medium transition-colors ${
      active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"
    }`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-2xl font-semibold tracking-tight">{t.taxTitle}</h1>
        {view === "masa" && (
          <div className="flex flex-wrap items-end gap-3">
            <DateFilter paramName="start" label={t.from} defaultValue={range.start} />
            <DateFilter paramName="end" label={t.to} defaultValue={range.end} />
            <PrintButton />
          </div>
        )}
      </div>

      {/* Which return to prepare */}
      <div className="flex gap-2 no-print">
        <Link href="/reports/tax?view=masa" className={tabCls(view === "masa")}>
          {t.taxMasa}
        </Link>
        <Link href="/reports/tax?view=tahunan" className={tabCls(view === "tahunan")}>
          {t.taxTahunan}
        </Link>
      </div>

      {view === "masa" ? (
        <MasaPpn t={t} range={range} />
      ) : (
        <div className="mx-auto max-w-2xl rounded-xl border bg-card p-8 text-center">
          <p className="text-base font-semibold">{t.taxTahunan}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t.taxTahunanSoon}</p>
        </div>
      )}
    </div>
  );
}

async function MasaPpn({
  t,
  range: { start, end, startDate, endDate },
}: {
  t: ReportsDict;
  range: ReturnType<typeof reportRange>;
}) {
  const [r, outputRows, inputRows] = await Promise.all([
    getPpnReport(startDate, endDate),
    getPpnOutputDetail(startDate, endDate),
    getPpnInputDetail(startDate, endDate),
  ]);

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
    <div className="mx-auto max-w-2xl rounded-xl border bg-card p-6">
      <div className="mb-4 border-b pb-3 text-center">
        <p className="text-base font-semibold">{t.companyName}</p>
        <p className="text-sm font-medium">{t.ppnTitle}</p>
        <p className="text-xs text-muted-foreground">
          {reportDate(start)} – {reportDate(end)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">{t.ppnSubtitle}</p>
      </div>

      <table className="w-full text-sm">
        <tbody>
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

    <FakturList t={t} title={t.ppnOutputList} rows={outputRows} />
    <FakturList t={t} title={t.ppnInputList} rows={inputRows} />
    </div>
  );
}

function FakturList({ t, title, rows }: { t: ReportsDict; title: string; rows: FakturRow[] }) {
  const totalDpp = rows.reduce((s, r) => s + r.dpp, 0);
  const totalPpn = rows.reduce((s, r) => s + r.ppn, 0);
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <div className="overflow-x-auto rounded-lg border">
        <Table className="max-sm:[&_td]:px-3" cards>
          <TableHeader>
            <TableRow>
              <TableHead>{t.ppnFakturDate}</TableHead>
              <TableHead>{t.ppnFakturNo}</TableHead>
              <TableHead>{t.ppnFakturParty}</TableHead>
              <TableHead>{t.ppnFakturNpwp}</TableHead>
              <TableHead className="text-right">{t.ppnFakturDpp}</TableHead>
              <TableHead className="text-right">{t.ppnFakturPpn}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                  {t.ppnNoFaktur}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r, i) => (
                <TableRow key={i} className={r.isReversal ? "text-muted-foreground" : ""}>
                  <TableCell className="whitespace-nowrap">{r.date.toLocaleDateString("id-ID")}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs max-sm:text-right">
                    {r.faktur || <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    {r.party}
                    {r.isReversal ? ` (${t.ppnReturnTag})` : ""}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs max-sm:text-right">
                    {r.npwp || "—"}
                  </TableCell>
                  <TableCell className="tabular-nums sm:text-right">
                    <Label>{t.ppnFakturDpp}</Label>
                    {formatIDR(r.dpp)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Label>{t.ppnFakturPpn}</Label>
                    {formatIDR(r.ppn)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {rows.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={4} className="font-medium max-sm:col-span-2 sm:text-right">
                  {t.ppnFakturTotal}
                </TableCell>
                <TableCell className="font-semibold tabular-nums sm:text-right">
                  <Label>{t.ppnFakturDpp}</Label>
                  {formatIDR(totalDpp)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  <Label>{t.ppnFakturPpn}</Label>
                  {formatIDR(totalPpn)}
                </TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}

/** The column's name in front of its amount, on a phone where the header is hidden. */
function Label({ children }: { children: string }) {
  return (
    <span className="mr-1.5 text-xs font-normal text-muted-foreground sm:hidden">{children}</span>
  );
}
