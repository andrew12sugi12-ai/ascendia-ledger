import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import type { getAnalytics } from "@/server/services/analytics.service";

const SMALL = "block text-xs font-normal text-muted-foreground";
const TOP_TOKO = 15;

/** The totals, who sold and who bought: for Analytics and the performance report. */
export function SalesFigures({
  data,
  dict,
}: {
  data: Awaited<ReturnType<typeof getAnalytics>>;
  dict: Dict;
}) {
  const t = dict.analytics;
  const margin = (pct: number) => fill(t.marginOf, { pct: percent(pct) });
  const { totals, noSalesman, topCustomers } = data;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.totalRevenue} value={formatIDR(totals.revenue)} />
        <Stat
          label={t.grossProfit}
          value={formatIDR(totals.grossProfit)}
          sub={margin(totals.marginPct)}
        />
        <Stat label={t.invoices} value={String(totals.invoices)} />
        <Stat label={t.deadStockItems} value={String(totals.deadStockCount)} />
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">{t.salesmanPerformance}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.salesman}</TableHead>
              <TableHead className="text-right">{t.revenue}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.grossProfit}</TableHead>
              <TableHead className="text-right">{t.attainment}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.salesmanPerformance.map((s) => (
              <TableRow key={s.id}>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{s.name}</span>
                  <span className={SMALL}>
                    {fill(t.salesmanLine, { toko: s.tokoCount, n: s.invoices })}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatIDR(s.revenue)}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(s.grossProfit)}
                  <span className={SMALL}>{margin(s.marginPct)}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {s.attainmentPct === null ? (
                    "—"
                  ) : (
                    <>
                      <span className={s.attainmentPct >= 100 ? "text-success" : undefined}>
                        {Math.round(s.attainmentPct)}%
                      </span>
                      <span className={`${SMALL} max-sm:hidden`}>
                        {fill(t.ofTarget, { amount: formatIDR(Math.round(s.target)) })}
                      </span>
                    </>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {(noSalesman.invoices > 0 || noSalesman.revenue !== 0) && (
              <TableRow>
                <TableCell className="whitespace-normal text-muted-foreground">
                  {t.noSalesman}
                  <span className={SMALL}>
                    {fill(t.invoiceCount, { n: noSalesman.invoices })}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(noSalesman.revenue)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(noSalesman.grossProfit)}
                  <span className={SMALL}>{margin(noSalesman.marginPct)}</span>
                </TableCell>
                <TableCell className="text-right">—</TableCell>
              </TableRow>
            )}
            {data.salesmanPerformance.length === 0 && noSalesman.invoices === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                  {t.noSalesmen}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold tracking-tight">{t.topToko}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.toko}</TableHead>
              <TableHead className="text-right">{t.revenue}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.grossProfit}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {topCustomers.slice(0, TOP_TOKO).map((c, i) => (
              <TableRow key={c.id}>
                <TableCell className="whitespace-normal">
                  <span className="mr-2 text-muted-foreground tabular-nums">{i + 1}.</span>
                  <span className="font-medium">{c.name}</span>
                  <span className={SMALL}>{fill(t.invoiceCount, { n: c.invoices })}</span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatIDR(c.revenue)}</TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(c.grossProfit)}
                  <span className={SMALL}>{margin(c.marginPct)}</span>
                </TableCell>
              </TableRow>
            ))}
            {topCustomers.length === 0 && (
              <TableRow>
                <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                  {t.noSales}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </>
  );
}

/** "12,5" for 12.46. */
export const percent = (pct: number) =>
  pct.toLocaleString("id-ID", { maximumFractionDigits: 1 });

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border bg-card p-3 sm:p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-semibold tabular-nums wrap-anywhere sm:text-xl">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
