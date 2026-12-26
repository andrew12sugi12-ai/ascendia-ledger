import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { dueDateOf, isPosted } from "@/server/sale-status";
import { getSale } from "@/server/services/sales.service";
import { formatIDR, formatNumber } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import { COMPANY_TAX, ppnDpp, formatNpwp } from "@/lib/company";
import { LetterheadCompact } from "@/components/layout/letterhead-compact";
import { CarbonCopies } from "@/components/layout/carbon-copies";
import { DocumentCopy } from "@/components/layout/document-copy";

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

export default async function SaleInvoiceFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const r = dict.reports;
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

  const copies = [
    { per: r.forBuyer, original: true },
    { per: r.forArchive, original: false },
  ];

  const body = (
    <div className="space-y-1.5 text-[10px] leading-tight">
      <LetterheadCompact
        companyName={r.companyName}
        address={r.companyAddress}
        phone={r.companyPhone}
        email={r.companyEmail}
      />

      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm font-bold uppercase">
            {r.invoiceTitle}
            {sale.isPpn && <span className="ml-1 font-normal">({dict.sales.ppnLabel})</span>}
          </p>
          <p>
            {r.invoiceNo}: {sale.reference || sale.id.slice(0, 8).toUpperCase()}
          </p>
          {sale.customerPo && (
            <p>
              {r.poNo}: {sale.customerPo}
            </p>
          )}
          {sale.isPpn && sale.fakturNumber && (
            <p>
              {dict.sales.fakturNumber}: {sale.fakturNumber}
            </p>
          )}
          {sale.isPpn && COMPANY_TAX.npwp && <p>NPWP: {formatNpwp(COMPANY_TAX.npwp)}</p>}
        </div>
        <div className="text-right">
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

      <div className="border-y py-1">
        <span className="text-muted-foreground">{dict.contacts.billedTo}: </span>
        <span className="font-medium">{sale.customer.name}</span>
        {sale.customer.address && <span> — {sale.customer.address}</span>}
      </div>

      <table className="w-full border-collapse text-[10px] [&_td]:border [&_td]:px-1 [&_td]:py-0.5 [&_th]:border [&_th]:px-1 [&_th]:py-0.5">
        <thead>
          <tr className="text-left">
            <th className="w-6">#</th>
            <th>{dict.products.sku}</th>
            <th>{dict.purchases.product}</th>
            <th className="text-right">{dict.common.quantity}</th>
            <th className="text-right">{dict.sales.unitPrice}</th>
            <th className="text-right">{dict.purchases.lineTotal}</th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((l, i) => (
            <tr key={l.id}>
              <td>{i + 1}</td>
              <td className="font-mono">{l.product.sku}</td>
              <td>{l.product.name}</td>
              <td className="text-right">{Number(l.quantity)}</td>
              <td className="text-right">{formatIDR(l.unitPrice)}</td>
              <td className="text-right">{formatIDR(l.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5} className="text-right">
              {dict.sales.subtotal}
            </td>
            <td className="text-right">{formatIDR(subtotal)}</td>
          </tr>
          {discount > 0 && (
            <tr>
              <td colSpan={5} className="text-right">
                {dict.sales.discountLine}
                {discountRatePct != null ? ` (${formatNumber(discountRatePct)}%)` : ""}
              </td>
              <td className="text-right">−{formatIDR(discount)}</td>
            </tr>
          )}
          {sale.isPpn ? (
            <>
              {discount > 0 && (
                <tr>
                  <td colSpan={5} className="text-right">
                    {dict.sales.dppLine}
                  </td>
                  <td className="text-right">{formatIDR(total)}</td>
                </tr>
              )}
              <tr>
                <td colSpan={5} className="text-right text-muted-foreground">
                  {r.dpp} (11/12)
                </td>
                <td className="text-right text-muted-foreground">{formatIDR(ppnDpp(total))}</td>
              </tr>
              <tr>
                <td colSpan={5} className="text-right">
                  {dict.sales.ppnLine}
                </td>
                <td className="text-right">{formatIDR(ppn)}</td>
              </tr>
              <tr>
                <td colSpan={5} className="text-right font-semibold">
                  {dict.common.total}
                </td>
                <td className="text-right font-bold">{formatIDR(grossTotal)}</td>
              </tr>
            </>
          ) : (
            <tr>
              <td colSpan={5} className="text-right font-semibold">
                {dict.common.total}
              </td>
              <td className="text-right font-bold">{formatIDR(total)}</td>
            </tr>
          )}
        </tfoot>
      </table>

      <p className="italic">
        <span className="text-muted-foreground not-italic">{r.terbilang}: </span>
        {terbilangRupiah(grossTotal)}
      </p>

      <div className="grid grid-cols-2 gap-6 pt-3 text-center">
        <div>
          <p className="text-muted-foreground">Hormat kami,</p>
          <div className="mt-8 border-t pt-0.5">{r.companyName}</div>
        </div>
        <div>
          <p className="text-muted-foreground">Penerima,</p>
          <div className="mt-8 border-t pt-0.5">{sale.customer.name}</div>
        </div>
      </div>
    </div>
  );

  return (
    <CarbonCopies
      copyCount={copies.length}
      cetakLabel={r.cetak}
      cetakRangkapLabel={r.cetakRangkap}
    >
      {copies.map((c, i) => (
        <DocumentCopy
          key={i}
          index={i}
          label={`${r.lembar} ${i + 1}/${copies.length} · ${c.per}${
            c.original ? ` (${r.copyOriginal})` : ""
          }`}
        >
          {body}
        </DocumentCopy>
      ))}
    </CarbonCopies>
  );
}
