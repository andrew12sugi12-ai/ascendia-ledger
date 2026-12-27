import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getDeliveryNoteForPrint } from "@/server/services/warehouse.service";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/warehouse/print-button";
import { LinkButton } from "@/components/ui/link-button";

function fmtQty(n: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
}

// The <title> becomes the default filename when the browser saves the page as
// PDF, so name the file after the surat jalan's unique number.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const note = await getDeliveryNoteForPrint(id);
  const code = note?.number || id.slice(0, 8).toUpperCase();
  return { title: `SuratJalan-${code.replace(/[^\w.-]+/g, "-")}` };
}

export default async function SuratJalanPrintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const dict = await getDict();
  const t = dict.warehouse;
  const note = await getDeliveryNoteForPrint(id);
  if (!note) notFound();

  const sale = note.sale;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-2 text-sm print:p-0">
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <LinkButton href={`/warehouse/deliveries/${id}/form`} variant="outline">
          {dict.reports.formVersion}
        </LinkButton>
        <PrintButton label={t.print} />
      </div>
      <Letterhead
        companyName={dict.reports.companyName}
        address={dict.reports.companyAddress}
        phone={dict.reports.companyPhone}
        email={dict.reports.companyEmail}
        web={dict.reports.companyWeb}
      />
      <div className="flex items-start justify-between">
        <p className="text-lg font-semibold uppercase">{t.deliveryNote}</p>
        <div className="text-right">
          <p className="font-mono text-base font-semibold">{note.number}</p>
          <p className="text-xs text-muted-foreground">
            {note.date.toLocaleDateString("id-ID")}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-y py-3">
        <div>
          <p className="text-xs uppercase text-muted-foreground">{t.recipient}</p>
          <p className="font-medium">{sale.customer.name}</p>
          {sale.customer.address && (
            <p className="whitespace-pre-line text-xs text-muted-foreground">
              {sale.customer.address}
            </p>
          )}
        </div>
        <div className="text-right text-xs">
          {note.driver && (
            <p>
              <span className="text-muted-foreground">{t.driver}: </span>
              {note.driver}
            </p>
          )}
          {note.vehicle && (
            <p>
              <span className="text-muted-foreground">{t.plateNo}: </span>
              {note.vehicle}
            </p>
          )}
          <p>
            <span className="text-muted-foreground">{t.order}: </span>
            {sale.reference || sale.id.slice(0, 8)}
          </p>
        </div>
      </div>

      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b text-left">
            <th className="w-10 py-1.5">#</th>
            <th className="py-1.5">{t.item}</th>
            <th className="w-24 py-1.5 text-right">{t.qty}</th>
          </tr>
        </thead>
        <tbody>
          {note.lines.map((line, i) => (
            <tr key={line.id} className="border-b">
              <td className="py-1.5 align-top">{i + 1}</td>
              <td className="py-1.5">
                <span className="font-mono text-xs">{line.product.sku}</span> — {line.product.name}
              </td>
              <td className="py-1.5 text-right">{fmtQty(Number(line.quantity))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {note.notes && (
        <p className="text-xs">
          <span className="text-muted-foreground">{t.notes}: </span>
          {note.notes}
        </p>
      )}

      <div className="grid grid-cols-3 gap-4 pt-10 text-center text-xs">
        {[t.signWarehouse, t.signDriver, t.signReceiver].map((label) => (
          <div key={label}>
            <div className="mb-1 border-b pb-10" />
            <p className="text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
