import Link from "next/link";
import { ListFilters } from "@/components/ui/list-filters";
import { Pager } from "@/components/ui/pager";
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
import { getDict } from "@/lib/i18n/server";
import { readListFilter, type SearchParams } from "@/lib/list-params";
import { listSalesReturns } from "@/server/services/sales-return.service";

export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const t = dict.returns;
  const filter = readListFilter(params);
  const { waiting, rows, total } = await listSalesReturns(filter);
  const filtered = !!(filter.q || filter.from || filter.to);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{fill(t.pickSale, { button: t.newReturn })}</p>
      </div>
      <ListFilters placeholder={t.searchHint} />

      {waiting.length > 0 && filter.page === 1 && (
        <section className="rounded-xl border bg-card p-4">
          <h2 className="font-medium">{t.waiting}</h2>
          <p className="text-sm text-muted-foreground">{t.waitingHelp}</p>
          <ul className="mt-3 divide-y border-t">
            {waiting.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-3 last:pb-0">
                <div className="min-w-0">
                  <Link href={`/returns/${r.id}`} className="font-medium hover:underline">
                    {r.customer.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {[r.date.toLocaleDateString("id-ID"), r.number, r.reason]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                <span className="shrink-0 text-sm tabular-nums">
                  {fill(dict.po.pieces, {
                    n: r.lines.reduce((sum, l) => sum + Number(l.quantity), 0).toLocaleString("id-ID"),
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{dict.sales.customer}</TableHead>
            <TableHead className="hidden sm:table-cell">{t.number}</TableHead>
            <TableHead className="hidden md:table-cell">{t.reason}</TableHead>
            <TableHead className="text-right">{t.returnValue}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const date = r.date.toLocaleDateString("id-ID");
            const number = r.number || r.id.slice(0, 8).toUpperCase();
            return (
              <TableRow key={r.id}>
                <TableCell className="hidden sm:table-cell">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link href={`/returns/${r.id}`} className="font-medium hover:underline">
                    {r.customer.name}
                  </Link>
                  <p className="text-xs text-muted-foreground sm:hidden">
                    {date} · {number}
                  </p>
                </TableCell>
                <TableCell className="hidden font-mono sm:table-cell">{number}</TableCell>
                <TableCell className="hidden whitespace-normal text-muted-foreground md:table-cell">
                  {r.reason || "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(Number(r.totalAmount) + Number(r.ppnAmount))}
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {filtered ? dict.list.nothing : t.noReturns}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Pager page={filter.page} total={total} params={params} />
    </div>
  );
}
