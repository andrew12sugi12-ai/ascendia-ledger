import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { dueDateOf, isPosted } from "@/server/sale-status";
import { getSale } from "@/server/services/sales.service";
import { formatIDR, formatNumber } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import { COMPANY_TAX, ppnDpp, formatNpwp } from "@/lib/company";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/reports/print-button";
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

// The <title> becomes the default filename when the browser saves the page as
// PDF, so name the file after the invoice's unique code.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sale = await getSale(id);
  const code = sale?.reference || id.slice(0, 8).toUpperCase();
  return { title: `Faktur-${code.replace(/[^\w.-]+/g, "-")}` };
}

export default async function SaleInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const { id } = await params;
  const sale = await getSale(id);
  // An order that is not approved has no invoice.
  if (!sale || !isPosted(sale.status)) notFound();
  const due = dueDateOf(sale);

  const total = Number(sale.totalAmount); // net goods, after potongan
  const discount = Number(sale.discountAmount);
  const discountRatePct = sale.discountRatePct != null ? Number(sale.discountRatePct) : null;
  const subtotal = total + discount; // gross goods
  const ppn = Number(sale.ppnAmount);
  const grossTotal = total + ppn;
  const fmtDate = (d: Date | null) =>
    d ? d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <LinkButton href={`/sales/${id}/invoice/form`} variant="outline">
          {dict.reports.formVersion}
        </LinkButton>
        <PrintButton />
      </div>

      <Letterhead
        companyName={dict.reports.companyName}
        address={dict.reports.companyAddress}
        phone={dict.reports.companyPhone}
        email={dict.reports.companyEmail}
        web={dict.reports.companyWeb}
      />

      <div className="flex items-start justify-between border-y py-3">
        <div>
          <p className="text-lg font-semibold">
            {dict.reports.invoiceTitle}
            {sale.isPpn && <span className="ml-2 text-sm font-normal">({dict.sales.ppnLabel})</span>}
          </p>
          <p className="text-sm">
            {dict.reports.invoiceNo}: {sale.reference || sale.id.slice(0, 8).toUpperCase()}
          </p>
          {sale.customerPo && (
            <p className="text-sm">
              {dict.reports.poNo}: {sale.customerPo}
            </p>
          )}
          {sale.isPpn && sale.fakturNumber && (
            <p className="text-sm">
              {dict.sales.fakturNumber}: {sale.fakturNumber}
            </p>
          )}
          {sale.isPpn && COMPANY_TAX.npwp && (
            <p className="text-sm">NPWP: {formatNpwp(COMPANY_TAX.npwp)}</p>
          )}
        </div>
        <div className="text-right text-sm">
          <p>
            {dict.common.date}: {fmtDate(sale.date)}
          </p>
          {due && (
            <p>
              {dict.contacts.dueDate}: {fmtDate(due)}
            </p>
          )}
        </div>
      </div>

      <div className="text-sm">
        <p className="text-muted-foreground">{dict.contacts.billedTo}:</p>
        <p className="font-medium">{sale.customer.name}</p>
        {sale.customer.address && <p>{sale.customer.address}</p>}
        {sale.customer.phone && <p>{sale.customer.phone}</p>}
        {sale.isPpn && sale.customer.npwp && <p>NPWP: {formatNpwp(sale.customer.npwp)}</p>}
      </div>

      <Table className="border [&_td]:border max-sm:[&_td]:px-1.5 [&_th]:border max-sm:[&_th]:px-1.5">
        <TableHeader>
          <TableRow>
            <TableHead className="hidden border sm:table-cell print:table-cell">
              {dict.products.sku}
            </TableHead>
            <TableHead className="border">{dict.purchases.product}</TableHead>
            <TableHead className="border text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden border text-right sm:table-cell print:table-cell">
              {dict.sales.unitPrice}
            </TableHead>
            <TableHead className="border text-right">{dict.purchases.lineTotal}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.lines.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="hidden font-mono sm:table-cell print:table-cell">
                {l.product.sku}
              </TableCell>
              <TableCell className="whitespace-normal">
                {l.product.name}
                <span className="block text-xs text-muted-foreground tabular-nums sm:hidden print:hidden">
                  {l.product.sku} · {formatIDR(l.unitPrice)}
                </span>
              </TableCell>
              <TableCell className="text-right">{Number(l.quantity)}</TableCell>
              <TableCell className="hidden text-right sm:table-cell print:table-cell">
                {formatIDR(l.unitPrice)}
              </TableCell>
              <TableCell className="text-right">{formatIDR(l.lineTotal)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <SumRow label={dict.sales.subtotal} amount={subtotal} />
          {discount > 0 && (
            <SumRow
              label={
                dict.sales.discountLine +
                (discountRatePct != null ? ` (${formatNumber(discountRatePct)}%)` : "")
              }
              amount={-discount}
            />
          )}
          {sale.isPpn && (
            <>
              {discount > 0 && <SumRow label={dict.sales.dppLine} amount={total} />}
              <SumRow
                label={`${dict.reports.dpp} (11/12)`}
                amount={ppnDpp(total)}
                className="text-muted-foreground"
              />
              <SumRow label={dict.sales.ppnLine} amount={ppn} />
            </>
          )}
          <SumRow label={dict.common.total} amount={grossTotal} className="font-semibold" />
        </TableFooter>
      </Table>

      <div className="rounded-md border bg-muted/30 p-3 text-sm">
        <span className="text-muted-foreground">{dict.reports.terbilang}: </span>
        <span className="font-medium italic">{terbilangRupiah(grossTotal)}</span>
      </div>

      <p className="text-xs text-muted-foreground">{dict.reports.companyBankNote}</p>

      <div className="grid grid-cols-2 gap-8 pt-8 text-center text-sm">
        <div>
          <p className="mb-16 text-muted-foreground">Hormat kami,</p>
          <p className="border-t pt-1">{dict.reports.companyName}</p>
        </div>
        <div>
          <p className="mb-16 text-muted-foreground">Penerima,</p>
          <p className="border-t pt-1">{sale.customer.name}</p>
        </div>
      </div>
    </div>
  );
}

/** A line of the sum. The code and price columns above it are not there on a phone. */
function SumRow({
  label,
  amount,
  className,
}: {
  label: string;
  amount: number;
  className?: string;
}) {
  return (
    <TableRow className={className}>
      <TableCell
        colSpan={2}
        className="hidden border-r-0! sm:table-cell print:table-cell"
      />
      <TableCell colSpan={2} className="border-l-0! text-right whitespace-normal">
        {label}
      </TableCell>
      <TableCell className="text-right">{formatIDR(amount)}</TableCell>
    </TableRow>
  );
}
