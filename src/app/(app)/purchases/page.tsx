import Link from "next/link";
import { OpenStatus } from "@/components/open-status";
import { WaitingGoods } from "@/components/purchases/waiting-goods";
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
import { listWaitingOrders } from "@/server/services/purchase-orders.service";
import { listPurchases } from "@/server/services/purchases.service";

const STATUSES = ["unpaid", "overdue"] as const;

export default async function PurchasesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const filter = readListFilter(params);
  const [{ rows, total, amount }, waiting] = await Promise.all([
    listPurchases(filter),
    // They have no bill yet, so they don't belong to "unpaid" or "overdue".
    filter.status || filter.page > 1 ? [] : listWaitingOrders(filter),
  ]);
  const filtered = !!(filter.q || filter.status || filter.from || filter.to);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.purchases.title}</h1>
        <LinkButton href="/purchases/new">{dict.purchases.newPurchase}</LinkButton>
      </div>
      <ListFilters
        placeholder={dict.purchases.searchHint}
        statuses={STATUSES.map((id) => ({ id, label: dict.list[id] }))}
      />
      <WaitingGoods orders={waiting} dict={dict} />

      {waiting.length > 0 && <h2 className="font-medium">{dict.po.purchases}</h2>}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{dict.purchases.supplier}</TableHead>
            <TableHead className="hidden md:table-cell">{dict.common.reference}</TableHead>
            <TableHead className="hidden lg:table-cell">{dict.contacts.dueDate}</TableHead>
            <TableHead className="hidden sm:table-cell">{dict.sales.paymentStatus}</TableHead>
            <TableHead className="text-right">{dict.common.total}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((purchase) => {
            const date = purchase.date.toLocaleDateString("id-ID");
            const status = <OpenStatus open={purchase.open} total={purchase.total} dict={dict} />;
            return (
              <TableRow key={purchase.id}>
                <TableCell className="hidden sm:table-cell">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link href={`/purchases/${purchase.id}`} className="font-medium hover:underline">
                    {purchase.supplier}
                  </Link>
                  <p className="text-xs text-muted-foreground sm:hidden">
                    {date}
                    {purchase.reference && ` · ${purchase.reference}`}
                  </p>
                  {purchase.orderNumber && (
                    <p className="text-xs text-muted-foreground">{purchase.orderNumber}</p>
                  )}
                </TableCell>
                <TableCell className="hidden whitespace-normal md:table-cell">
                  {purchase.reference ||
                    (purchase.orderNumber ? (
                      // The warehouse recorded it. Only the supplier's invoice is missing.
                      <Link
                        href={`/purchases/${purchase.id}/edit`}
                        className="underline underline-offset-2"
                      >
                        {dict.po.addInvoice}
                      </Link>
                    ) : (
                      "—"
                    ))}
                </TableCell>
                <TableCell className="hidden lg:table-cell">
                  {purchase.dueDate?.toLocaleDateString("id-ID") ?? "—"}
                </TableCell>
                <TableCell className="hidden sm:table-cell">{status}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(purchase.total)}
                  <div className="mt-1 sm:hidden">{status}</div>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                {filtered ? dict.list.nothing : dict.purchases.noPurchases}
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
