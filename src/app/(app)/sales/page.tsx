import Link from "next/link";
import { OpenStatus } from "@/components/open-status";
import { UnpostedBadge } from "@/components/sales/unposted-badge";
import { LinkButton } from "@/components/ui/link-button";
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
import { isPosted } from "@/server/sale-status";
import { listSales } from "@/server/services/sales.service";

const STATUSES = ["unpaid", "overdue", "waiting", "rejected"] as const;

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const filter = readListFilter(params);
  const { rows, total, amount } = await listSales(filter);
  const filtered = !!(filter.q || filter.status || filter.from || filter.to);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.sales.title}</h1>
        <LinkButton href="/sales/new">{dict.sales.newSale}</LinkButton>
      </div>
      <ListFilters
        placeholder={dict.sales.searchHint}
        statuses={STATUSES.map((id) => ({ id, label: dict.list[id] }))}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{dict.sales.customer}</TableHead>
            <TableHead className="hidden md:table-cell">{dict.sales.invoiceNo}</TableHead>
            <TableHead className="hidden lg:table-cell">{dict.contacts.dueDate}</TableHead>
            <TableHead className="hidden sm:table-cell">{dict.sales.paymentStatus}</TableHead>
            <TableHead className="text-right">{dict.common.total}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((sale) => {
            const date = sale.date.toLocaleDateString("id-ID");
            const status = isPosted(sale.status) ? (
              <OpenStatus open={sale.open} total={sale.total} dict={dict} />
            ) : (
              <UnpostedBadge status={sale.status} dict={dict} />
            );
            return (
              <TableRow key={sale.id}>
                <TableCell className="hidden sm:table-cell">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link href={`/sales/${sale.id}`} className="font-medium hover:underline">
                    {sale.customer}
                  </Link>
                  <p className="text-xs text-muted-foreground sm:hidden">
                    {date}
                    {sale.reference && ` · ${sale.reference}`}
                  </p>
                </TableCell>
                <TableCell className="hidden whitespace-normal md:table-cell">
                  {sale.reference || "—"}
                  {sale.customerPo && (
                    <span className="block text-xs text-muted-foreground">PO {sale.customerPo}</span>
                  )}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  {sale.dueDate?.toLocaleDateString("id-ID") ?? "—"}
                </TableCell>
                <TableCell className="hidden sm:table-cell">{status}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(sale.total)}
                  <div className="mt-1 sm:hidden">{status}</div>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                {filtered ? dict.list.nothing : dict.sales.noSales}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {filtered && total > 0 && (
        <p className="text-right text-sm font-medium tabular-nums">
          {fill(dict.list.sum, { amount: formatIDR(amount) })}
        </p>
      )}
      <Pager page={filter.page} total={total} params={params} />
    </div>
  );
}
