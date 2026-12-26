import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getSale } from "@/server/services/sales.service";
import { formatIDR } from "@/lib/currency";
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
  if (!sale) notFound();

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
      <div className="flex justify-end gap-2 print:hidden">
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
          {sale.dueDate && (
            <p>
              {dict.contacts.dueDate}: {fmtDate(sale.dueDate)}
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

      <Table className="border [&_td]:border [&_th]:border">
        <TableHeader>
          <TableRow>
            <TableHead className="border">{dict.products.sku}</TableHead>
            <TableHead className="border">{dict.purchases.product}</TableHead>
            <TableHead className="border text-right">{dict.common.quantity}</TableHead>
            <TableHead className="border text-right">{dict.sales.unitPrice}</TableHead>
            <TableHead className="border text-right">{dict.purchases.lineTotal}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {sale.lines.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="font-mono">{l.product.sku}</TableCell>
              <TableCell>{l.product.name}</TableCell>
              <TableCell className="text-right">{Number(l.quantity)}</TableCell>
              <TableCell className="text-right">{formatIDR(l.unitPrice)}</TableCell>
              <TableCell className="text-right">{formatIDR(l.lineTotal)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={4} className="text-right">
              {dict.sales.subtotal}
            </TableCell>
            <TableCell className="text-right">{formatIDR(subtotal)}</TableCell>
          </TableRow>
          {discount > 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-right">
                {dict.sales.discountLine}
                {discountRatePct != null ? ` (${discountRatePct}%)` : ""}
              </TableCell>
              <TableCell className="text-right">−{formatIDR(discount)}</TableCell>
            </TableRow>
          )}
          {sale.isPpn ? (
            <>
              {discount > 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-right">
                    {dict.sales.dppLine}
                  </TableCell>
                  <TableCell className="text-right">{formatIDR(total)}</TableCell>
                </TableRow>
              )}
              <TableRow>
                <TableCell colSpan={4} className="text-right text-muted-foreground">
                  {dict.reports.dpp} (11/12)
                </TableCell>
                <TableCell className="text-right text-muted-foreground">
                  {formatIDR(ppnDpp(total))}
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={4} className="text-right">
                  {dict.sales.ppnLine}
                </TableCell>
                <TableCell className="text-right">{formatIDR(ppn)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={4} className="text-right font-medium">
                  {dict.common.total}
                </TableCell>
                <TableCell className="text-right font-semibold">{formatIDR(grossTotal)}</TableCell>
              </TableRow>
            </>
          ) : (
            <TableRow>
              <TableCell colSpan={4} className="text-right font-medium">
                {dict.common.total}
              </TableCell>
              <TableCell className="text-right font-semibold">{formatIDR(total)}</TableCell>
            </TableRow>
          )}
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
