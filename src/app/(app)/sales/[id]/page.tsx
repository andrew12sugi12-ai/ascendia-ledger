import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Details } from "@/components/details";
import { OpenStatus } from "@/components/open-status";
import { UnpostedBadge } from "@/components/sales/unposted-badge";
import { LinkButton } from "@/components/ui/link-button";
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
import { deleteSaleAction } from "@/server/actions/sales.actions";
import { dueDateOf, isPosted } from "@/server/sale-status";
import { loadCustomerAccounts, openDocuments } from "@/server/services/balances.service";
import { getSale } from "@/server/services/sales.service";

const day = (date: Date) => date.toLocaleDateString("id-ID");

export default async function SaleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, sale] = await Promise.all([getDict(), getSale(id)]);
  if (!sale) notFound();
  const t = dict.sales;
  // A waiting or rejected order has no invoice, and nothing left the shelf to
  // return or re-enter. Waiting orders are decided on the Approvals page.
  const posted = isPosted(sale.status);
  const due = dueDateOf(sale);
  const open =
    posted && due
      ? openDocuments(await loadCustomerAccounts({ id: sale.customerId })).get(sale.id)
      : undefined;
  const total = Number(sale.totalAmount.plus(sale.ppnAmount));
  const journals = [
    { entry: sale.revenueJournalEntry, label: t.revenueJournalEntry },
    { entry: sale.cogsJournalEntry, label: t.cogsJournalEntry },
  ].flatMap(({ entry, label }) =>
    entry ? [{ href: `/journal-entries/${entry.id}`, label }] : []
  );
  const documents = [
    ...sale.deliveryNotes.map((d) => ({
      href: `/warehouse/deliveries/${d.id}/print`,
      label: fill(t.sjDoc, { number: d.number }),
    })),
    ...sale.salesReturns.map((r) => ({
      href: `/returns/${r.id}`,
      label: fill(t.returnDoc, { number: r.number ?? day(r.date) }),
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {t.saleTitle}: {sale.customer.name}
          </h1>
          <UnpostedBadge status={sale.status} dict={dict} />
        </div>
        <div className="flex flex-wrap gap-2">
          {posted && (
            <>
              <LinkButton href={`/sales/${sale.id}/invoice`} variant="outline" size="sm">
                {dict.reports.exportInvoice}
              </LinkButton>
              <LinkButton href={`/sales/${sale.id}/return`} variant="outline" size="sm">
                {dict.returns.newReturn}
              </LinkButton>
              <LinkButton href={`/sales/${sale.id}/edit`} variant="outline" size="sm">
                {dict.common.edit}
              </LinkButton>
            </>
          )}
          {sale.status === "PENDING" ? (
            <LinkButton href="/approvals" variant="outline" size="sm">
              {dict.approvals.title}
            </LinkButton>
          ) : (
            <ConfirmDeleteButton
              action={deleteSaleAction.bind(null, sale.id)}
              description={`${t.saleTitle}: ${sale.customer.name}, ${day(sale.date)}`}
              redirectTo="/sales"
            />
          )}
        </div>
      </div>

      <Details
        rows={[
          [dict.common.date, day(sale.date)],
          // An order has no invoice number until it is approved.
          [t.invoiceNo, posted && sale.reference],
          [t.customerPo, sale.customerPo ?? (!posted && sale.reference)],
          [dict.contacts.salesman, sale.salesman?.name],
          [t.receivedVia, `${sale.paymentAccount.code} — ${sale.paymentAccount.name}`],
          [dict.contacts.dueDate, due && day(due)],
          [
            t.paymentStatus,
            posted && <OpenStatus open={open ?? null} total={total} dict={dict} />,
          ],
          [t.fakturNumber, sale.fakturNumber],
          [t.documents, documents.length > 0 && <Links links={documents} />],
          [t.journals, journals.length > 0 && <Links links={journals} />],
        ]}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.unitPrice}</TableHead>
            <TableHead className="text-right">{dict.purchases.lineTotal}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.lineCogs}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.lines.map((line) => (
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
                  × {formatIDR(line.unitPrice)}
                </span>
              </TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {formatIDR(line.unitPrice)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(line.lineTotal)}</TableCell>
              <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                {formatIDR(line.lineCOGS)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <dl className="ml-auto max-w-sm space-y-1 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&_dd]:tabular-nums">
        {(sale.discountAmount.greaterThan(0) || sale.isPpn) && (
          <div>
            <dt className="text-muted-foreground">{t.subtotal}</dt>
            <dd>{formatIDR(sale.totalAmount.plus(sale.discountAmount))}</dd>
          </div>
        )}
        {sale.discountAmount.greaterThan(0) && (
          <div>
            <dt className="text-muted-foreground">
              {t.discountLine}
              {sale.discountRatePct && ` ${Number(sale.discountRatePct)}%`}
            </dt>
            <dd>−{formatIDR(sale.discountAmount)}</dd>
          </div>
        )}
        {sale.isPpn && (
          <div>
            <dt className="text-muted-foreground">{t.ppnLine}</dt>
            <dd>{formatIDR(sale.ppnAmount)}</dd>
          </div>
        )}
        <div className="border-t pt-1 text-base font-semibold">
          <dt>{t.invoiceTotal}</dt>
          <dd>{formatIDR(total)}</dd>
        </div>
        <div className="text-muted-foreground">
          <dt>{dict.reports.cogsSection}</dt>
          <dd>{formatIDR(sale.totalCOGS)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Links({ links }: { links: { href: string; label: string }[] }) {
  return (
    <span className="flex flex-wrap gap-x-3">
      {links.map((l) => (
        <Link key={l.href} href={l.href} className="underline underline-offset-2">
          {l.label}
        </Link>
      ))}
    </span>
  );
}
