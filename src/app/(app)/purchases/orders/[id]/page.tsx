import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Details } from "@/components/details";
import { PurchaseOrderStatus } from "@/components/purchases/order-status";
import { PortButton } from "@/components/purchases/port-button";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR, formatNumber } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { isExpected } from "@/lib/purchase-order";
import {
  closePurchaseOrderAction,
  deletePurchaseOrderAction,
  reopenPurchaseOrderAction,
  undoArriveAtPortAction,
} from "@/server/actions/purchase-orders.actions";
import { getPurchaseOrder } from "@/server/services/purchase-orders.service";

const day = (date: Date) => date.toLocaleDateString("id-ID");

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, order] = await Promise.all([getDict(), getPurchaseOrder(id)]);
  if (!order) notFound();
  const t = dict.po;
  const waiting = isExpected(order.status);
  const unused = order.purchases.length + order.deposits.length === 0;
  const goods = new Map(order.goods.map((g) => [g.productId, g]));

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-3 lg:flex-row">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">
            {order.number}: {order.supplier.name}
          </h1>
          <PurchaseOrderStatus {...order} dict={dict} />
        </div>
        <div className="flex flex-wrap gap-2 lg:max-w-1/2 lg:shrink-0 lg:justify-end">
          {waiting && (
            <>
              {!order.atPort && (
                <PortButton
                  orderId={order.id}
                  name={`${order.number}: ${order.supplier.name}`}
                  expectedDate={order.expectedDate}
                />
              )}
              <LinkButton href={`/payments/new?po=${order.id}`} variant="outline" size="sm">
                {t.payDepositButton}
              </LinkButton>
            </>
          )}
          <LinkButton href={`/purchases/orders/${order.id}/print`} variant="outline" size="sm">
            {t.print}
          </LinkButton>
          <LinkButton href={`/purchases/orders/${order.id}/edit`} variant="outline" size="sm">
            {dict.common.edit}
          </LinkButton>
          {order.atPort && (
            <ConfirmButton
              label={t.notAtPort}
              title={t.notAtPortTitle}
              description={`${order.number}: ${order.supplier.name}`}
              body={t.notAtPortBody}
              done={t.notAtPortDone}
              action={undoArriveAtPortAction.bind(null, order.id)}
            />
          )}
          {waiting && (
            <ConfirmButton
              label={t.close}
              title={t.closeTitle}
              description={`${order.number}: ${order.supplier.name}`}
              body={t.closeBody}
              done={t.closeDone}
              action={closePurchaseOrderAction.bind(null, order.id)}
            />
          )}
          {(order.status === "closed" || order.status === "cancelled") && (
            <ConfirmButton
              label={t.reopen}
              title={t.reopenTitle}
              description={`${order.number}: ${order.supplier.name}`}
              body={t.reopenBody}
              done={t.reopenDone}
              action={reopenPurchaseOrderAction.bind(null, order.id)}
            />
          )}
          {unused && (
            <ConfirmDeleteButton
              action={deletePurchaseOrderAction.bind(null, order.id)}
              description={`${order.number}: ${order.supplier.name}`}
              redirectTo="/purchases"
            />
          )}
        </div>
      </div>

      <Details
        rows={[
          [
            dict.purchases.supplier,
            <Link
              key="supplier"
              href={`/suppliers/${order.supplierId}`}
              className="underline underline-offset-2"
            >
              {order.supplier.name}
            </Link>,
          ],
          [dict.common.date, day(order.date)],
          [t.toPort, order.atPort && order.portDate && day(order.portDate)],
          [t.expected, order.expectedDate && day(order.expectedDate)],
          [t.value, formatIDR(order.total)],
          [t.notes, order.notes],
        ]}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">
              {dict.products.unitCost}
            </TableHead>
            <TableHead className="text-right">{t.ordered}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.progress}</TableHead>
            <TableHead className="text-right">{t.left}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {order.lines.map((line) => {
            const now = goods.get(line.productId);
            return (
              <TableRow key={line.id} className="[&_td]:align-top">
                <TableCell className="whitespace-normal">
                  {line.product.name}
                  <span className="block font-mono text-xs text-muted-foreground">
                    {line.product.sku}
                  </span>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(line.unitCost)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatNumber(Number(line.quantity))}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatNumber(now?.arrived ?? 0)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatNumber(now?.left ?? 0)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <div className="grid gap-6 lg:grid-cols-2">
        <Documents
          title={t.purchases}
          empty={t.noPurchases}
          rows={order.purchases.map((p) => ({
            id: p.id,
            href: `/purchases/${p.id}`,
            label: [day(p.date), p.reference].filter(Boolean).join(" · "),
            amount: Number(p.totalAmount),
          }))}
        />
        <Documents
          title={t.deposits}
          empty={t.noDeposits}
          note={
            waiting && order.held > 0 ? fill(t.held, { amount: formatIDR(order.held) }) : undefined
          }
          rows={order.deposits.map((d) => ({
            id: d.id,
            href: `/journal-entries/${d.journalEntryId}`,
            label: [day(d.date), d.account.name, d.reference].filter(Boolean).join(" · "),
            amount: Number(d.amount),
          }))}
        />
      </div>
    </div>
  );
}

function Documents({
  title,
  empty,
  note,
  rows,
}: {
  title: string;
  empty: string;
  note?: string;
  rows: { id: string; href: string; label: string; amount: number }[];
}) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-medium">{title}</h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {rows.map((r) => (
            <li key={r.id} className="flex justify-between gap-3 px-4 py-2.5">
              <Link href={r.href} className="min-w-0 wrap-anywhere hover:underline">
                {r.label}
              </Link>
              <span className="shrink-0 tabular-nums">{formatIDR(r.amount)}</span>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="text-sm text-muted-foreground">{note}</p>}
    </section>
  );
}
