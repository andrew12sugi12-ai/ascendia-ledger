import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import Link from "next/link";
import { getSale } from "@/server/services/sales.service";
import { deleteSaleAction } from "@/server/actions/admin.actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { LinkButton } from "@/components/ui/link-button";
import { formatIDR } from "@/lib/currency";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function SaleDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const { id } = await params;
  const sale = await getSale(id);
  if (!sale) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.sales.saleTitle}</h1>
          <p className="text-sm text-muted-foreground">
            {sale.date.toLocaleDateString("id-ID")} · {sale.customer.name}
          </p>
        </div>
        <div className="flex gap-2">
          <LinkButton href={`/sales/${sale.id}/invoice`} variant="outline" size="sm">
            {dict.reports.exportInvoice}
          </LinkButton>
          <LinkButton href={`/sales/${sale.id}/return`} variant="outline" size="sm">
            {dict.returns.newReturn}
          </LinkButton>
          <LinkButton href={`/sales/${sale.id}/edit`} variant="outline" size="sm">
            {dict.common.edit}
          </LinkButton>
          <ConfirmDeleteButton
            action={deleteSaleAction.bind(null, sale.id)}
            description={`${dict.sales.saleTitle}: ${sale.customer.name} — ${sale.date.toLocaleDateString("id-ID")}`}
            redirectTo="/sales"
          />
        </div>
      </div>

      {sale.salesman && (
        <p className="text-sm text-muted-foreground">
          {dict.contacts.salesman}: {sale.salesman.name}
        </p>
      )}
      {sale.reference && (
        <p className="text-sm text-muted-foreground">{dict.common.reference}: {sale.reference}</p>
      )}
      {sale.dueDate && (
        <p className="text-sm text-muted-foreground">
          {dict.contacts.dueDate}: {sale.dueDate.toLocaleDateString("id-ID")}
        </p>
      )}
      {sale.isPpn && (
        <p className="text-sm text-muted-foreground">
          {dict.sales.ppnLabel}: {dict.sales.ppnOn}
          {sale.fakturNumber ? ` · ${dict.sales.fakturNumber}: ${sale.fakturNumber}` : ""}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="text-right">{dict.sales.unitPrice}</TableHead>
            <TableHead className="text-right">{dict.purchases.lineTotal}</TableHead>
            <TableHead className="text-right">{dict.sales.lineCogs}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.lines.map((line) => (
            <TableRow key={line.id}>
              <TableCell>
                {line.product.sku} — {line.product.name}
              </TableCell>
              <TableCell className="text-right">{Number(line.quantity)}</TableCell>
              <TableCell className="text-right">{formatIDR(line.unitPrice)}</TableCell>
              <TableCell className="text-right">{formatIDR(line.lineTotal)}</TableCell>
              <TableCell className="text-right">{formatIDR(line.lineCOGS)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={3}>{dict.common.total}</TableCell>
            <TableCell className="text-right">{formatIDR(sale.totalAmount)}</TableCell>
            <TableCell className="text-right">{formatIDR(sale.totalCOGS)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>

      {sale.isPpn && (
        <div className="flex flex-col items-end gap-1 text-sm">
          <div className="flex w-full max-w-xs justify-between">
            <span className="text-muted-foreground">{dict.sales.subtotal}</span>
            <span>{formatIDR(sale.totalAmount)}</span>
          </div>
          <div className="flex w-full max-w-xs justify-between">
            <span className="text-muted-foreground">{dict.sales.ppnLine}</span>
            <span>{formatIDR(sale.ppnAmount)}</span>
          </div>
          <div className="flex w-full max-w-xs justify-between border-t pt-1 font-semibold">
            <span>{dict.common.total}</span>
            <span>{formatIDR(Number(sale.totalAmount) + Number(sale.ppnAmount))}</span>
          </div>
        </div>
      )}

      <p className="text-sm">
        {dict.sales.receivedVia} {sale.paymentAccount.code} — {sale.paymentAccount.name}
      </p>

      <div className="flex gap-4 text-sm">
        {sale.revenueJournalEntry && (
          <Link href={`/journal-entries/${sale.revenueJournalEntry.id}`} className="underline">
            {dict.sales.revenueJournalEntry}
          </Link>
        )}
        {sale.cogsJournalEntry && (
          <Link href={`/journal-entries/${sale.cogsJournalEntry.id}`} className="underline">
            {dict.sales.cogsJournalEntry}
          </Link>
        )}
      </div>
    </div>
  );
}
