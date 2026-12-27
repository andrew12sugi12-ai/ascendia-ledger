import { notFound } from "next/navigation";
import Link from "next/link";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { deleteSalesReturnAction } from "@/server/actions/sales-return.actions";
import { getSalesReturn } from "@/server/services/sales-return.service";

export default async function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [dict, { id }] = await Promise.all([getDict(), params]);
  const t = dict.returns;
  const ret = await getSalesReturn(id);
  if (!ret) notFound();

  const number = ret.number || id.slice(0, 8).toUpperCase();
  const goods = ret.lines.reduce((sum, l) => sum + Number(l.lineTotal), 0);
  const net = Number(ret.totalAmount);
  const ppn = Number(ret.ppnAmount);
  const pending = ret.revenueJournalEntryId === null;
  const totals: [string, number][] = [
    ...(!pending && goods - net > 0.005
      ? ([
          [t.goodsValue, goods],
          [t.discountShare, net - goods],
        ] as [string, number][])
      : []),
    ...(ppn > 0 ? [[dict.sales.ppnLine, ppn] as [string, number]] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t.returnTitle}: {number}
          </h1>
          <p className="text-sm text-muted-foreground">
            {ret.date.toLocaleDateString("id-ID")} · {ret.customer.name} ·{" "}
            <Link href={`/sales/${ret.saleId}`} className="underline">
              {t.againstSale}
              {ret.sale.reference && ` ${ret.sale.reference}`}
            </Link>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={ret.restock ? "outline" : "secondary"}>
            {pending ? t.waiting : ret.restock ? t.restocked : t.notRestocked}
          </Badge>
          <ConfirmDeleteButton
            action={deleteSalesReturnAction.bind(null, id)}
            description={`${t.returnTitle} ${number}: ${ret.customer.name}`}
            redirectTo="/returns"
          />
        </div>
      </div>

      {pending && <p className="max-w-2xl text-sm">{t.waitingHelp}</p>}
      {ret.reason && (
        <p className="text-sm text-muted-foreground">
          {t.reason}: {ret.reason}
        </p>
      )}

      {ret.receiptNote && (
        <p className="text-sm text-muted-foreground">
          {t.warehouseNote}: {ret.receiptNote}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{dict.sales.unitPrice}</TableHead>
            <TableHead className="text-right">{dict.purchases.lineTotal}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ret.lines.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="whitespace-normal">
                {l.product.sku} — {l.product.name}
                {l.announcedQty && !l.announcedQty.equals(l.quantity) && (
                  <span className="block text-xs text-warning">
                    {fill(t.counted, { n: Number(l.announcedQty), m: Number(l.quantity) })}
                  </span>
                )}
                {l.damagedQty.greaterThan(0) && (
                  <span className="block text-xs text-destructive">
                    {fill(dict.warehouse.nDamaged, { n: Number(l.damagedQty) })}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{Number(l.quantity)}</TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {formatIDR(l.unitPrice)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(l.lineTotal)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          {[
            ...totals,
            (pending ? [t.goodsValue, goods] : [t.returnValue, net + ppn]) as [string, number],
          ].map(([label, amount]) => (
            <TableRow key={label}>
              <TableCell colSpan={2} className="whitespace-normal">
                {label}
              </TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="text-right tabular-nums">{formatIDR(amount)}</TableCell>
            </TableRow>
          ))}
        </TableFooter>
      </Table>
    </div>
  );
}
