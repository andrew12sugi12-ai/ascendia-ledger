import { DateFilter } from "@/components/reports/date-filter";
import { SalesFigures, percent } from "@/components/reports/sales-figures";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import type { Dict } from "@/lib/i18n/dictionaries";
import { getDict } from "@/lib/i18n/server";
import { PRODUCT_CLASSES } from "@/lib/inventory-scope";
import { reportRange } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { getAnalytics } from "@/server/services/analytics.service";

const quantity = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const t = dict.analytics;
  const { start, end, startDate, endDate } = reportRange(params.from, params.to);
  const data = await getAnalytics(startDate, endDate);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.nav.analytics}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <DateFilter paramName="from" label={dict.reports.from} defaultValue={start} />
          <DateFilter paramName="to" label={dict.reports.to} defaultValue={end} />
        </div>
      </div>

      <SalesFigures data={data} dict={dict} />
      <section className="space-y-5">
        <div className="space-y-2">
          <h2 className="text-lg font-semibold tracking-tight">{t.productMovement}</h2>
          <p className="max-w-3xl text-sm text-muted-foreground">
            {t.productMovementHelp} {t.productMovementBicycleHelp}
          </p>
        </div>
        {PRODUCT_CLASSES.map((type) => (
          <MovementTable
            key={type}
            title={t.classes[type]}
            rows={data.movement.filter((p) => p.type === type)}
            t={t}
          />
        ))}
      </section>
    </div>
  );
}

type Movement = Awaited<ReturnType<typeof getAnalytics>>["movement"];

const TONE = {
  FAST: "text-success",
  NORMAL: "text-muted-foreground",
  SLOW: "text-warning",
  DEAD: "text-destructive",
};

/** How fast each product leaves the shelf. */
function MovementTable({
  title,
  rows,
  t,
}: {
  title: string;
  rows: Movement;
  t: Dict["analytics"];
}) {
  const label = { FAST: t.fast, NORMAL: t.normal, SLOW: t.slow, DEAD: t.dead };
  return (
    <div className="space-y-2">
      <h3 className="font-medium">{title}</h3>
      <Table className="sm:table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="sm:w-[45%]">{t.product}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{t.revenue}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.daysOfStock}</TableHead>
            <TableHead className="text-right">{t.movement}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const days = p.daysOfStock === null ? "—" : fill(t.daysLeft, { n: Math.round(p.daysOfStock) });
            return (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{p.name}</span>{" "}
                  <span className="text-xs text-muted-foreground">{p.sku}</span>
                  <span className="block text-xs text-muted-foreground">
                    {fill(p.ckd ? t.buildLine : t.stockLine, {
                      sold: quantity(p.unitsSold),
                      stock: quantity(p.onHand),
                    })}
                  </span>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatIDR(p.revenue)}
                  {p.revenue !== 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {fill(t.marginOf, { pct: percent(p.marginPct) })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">{days}</TableCell>
                <TableCell className={cn("text-right font-medium", TONE[p.category])}>
                  {label[p.category]}
                  <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                    {days}
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                {t.noProducts}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
