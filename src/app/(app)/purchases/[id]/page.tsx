import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Details } from "@/components/details";
import { OpenStatus } from "@/components/open-status";
import { LinkButton } from "@/components/ui/link-button";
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
import { getDict } from "@/lib/i18n/server";
import { deleteLandedCostAction } from "@/server/actions/landed-cost.actions";
import { deletePurchaseAction } from "@/server/actions/purchases.actions";
import { loadSupplierAccounts, openDocuments } from "@/server/services/balances.service";
import { getPurchase } from "@/server/services/purchases.service";

const day = (date: Date) => date.toLocaleDateString("id-ID");

export default async function PurchaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, purchase] = await Promise.all([getDict(), getPurchase(id)]);
  if (!purchase) notFound();
  const t = dict.purchases;
  const l = dict.landedCost;
  const accounts = await loadSupplierAccounts({ id: purchase.supplierId });
  const open = openDocuments(accounts).get(purchase.id) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
        <h1 className="text-2xl font-semibold tracking-tight">
          {t.purchaseTitle}: {purchase.supplier.name}
        </h1>
        <div className="flex flex-wrap gap-2">
          <LinkButton href={`/purchases/${purchase.id}/landed-cost`} variant="outline" size="sm">
            {l.addButton}
          </LinkButton>
          <LinkButton href={`/purchases/${purchase.id}/edit`} variant="outline" size="sm">
            {dict.common.edit}
          </LinkButton>
          <ConfirmDeleteButton
            action={deletePurchaseAction.bind(null, purchase.id)}
            description={`${t.purchaseTitle}: ${purchase.supplier.name}, ${day(purchase.date)}`}
            redirectTo="/purchases"
          />
        </div>
      </div>

      <Details
        rows={[
          [dict.common.date, day(purchase.date)],
          [dict.common.reference, purchase.reference],
          [
            dict.po.number,
            purchase.purchaseOrder && (
              <Link
                key="order"
                href={`/purchases/orders/${purchase.purchaseOrder.id}`}
                className="underline underline-offset-2"
              >
                {purchase.purchaseOrder.number}
              </Link>
            ),
          ],
          [t.paidVia, `${purchase.paymentAccount.code} — ${purchase.paymentAccount.name}`],
          [dict.contacts.dueDate, purchase.dueDate && day(purchase.dueDate)],
          [
            dict.sales.paymentStatus,
            <OpenStatus
              key="status"
              open={open}
              total={Number(purchase.totalAmount)}
              dict={dict}
            />,
          ],
          [
            dict.sales.journals,
            <Link
              key="journal"
              href={`/journal-entries/${purchase.journalEntryId}`}
              className="underline underline-offset-2"
            >
              {t.linkedToJournal}
            </Link>,
          ],
        ]}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.product}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">
              {dict.products.unitCost}
            </TableHead>
            <TableHead className="text-right">{t.lineTotal}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchase.lines.map((line) => (
            <TableRow key={line.id} className="[&_td]:align-top">
              <TableCell className="whitespace-normal">
                {line.product.name}
                <span className="block font-mono text-xs text-muted-foreground">
                  {line.product.sku}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {Number(line.quantity).toLocaleString("id-ID")}
                <span className="block text-xs text-muted-foreground sm:hidden">
                  × {formatIDR(line.unitCost)}
                </span>
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {formatIDR(line.unitCost)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(line.lineTotal)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>{dict.common.total}</TableCell>
            <TableCell />
            <TableCell className="hidden sm:table-cell" />
            <TableCell className="text-right tabular-nums">
              {formatIDR(purchase.totalAmount)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>

      {purchase.landedCosts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{l.appliedTitle}</h2>
          <ul className="space-y-3">
            {purchase.landedCosts.map((cost) => {
              const title = [day(cost.date), cost.reference].filter(Boolean).join(" · ");
              const amounts = [
                [l.colFreight, cost.freight],
                [l.colInsurance, cost.insurance],
                [l.colBea, cost.beaMasuk],
                [l.colPpn, cost.ppnImpor],
                [l.colToInventory, cost.toInventory],
                [l.toCOGS, cost.toCOGS],
              ] as const;
              return (
                <li key={cost.id} className="space-y-3 rounded-lg border p-4 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/journal-entries/${cost.journalEntryId}`}
                      className="font-medium underline underline-offset-2"
                    >
                      {title}
                    </Link>
                    <ConfirmDeleteButton
                      action={deleteLandedCostAction.bind(null, cost.id)}
                      description={`${l.title}: ${title}`}
                      body={l.removeBody}
                      size="xs"
                    />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-6">
                    {amounts.map(([label, amount]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="tabular-nums">{formatIDR(amount)}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
