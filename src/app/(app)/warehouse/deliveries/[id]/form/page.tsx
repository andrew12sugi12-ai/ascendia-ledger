import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getDeliveryNoteForPrint } from "@/server/services/warehouse.service";
import { LetterheadCompact } from "@/components/layout/letterhead-compact";
import { CarbonCopies } from "@/components/layout/carbon-copies";
import { DocumentCopy } from "@/components/layout/document-copy";

function fmtQty(n: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
}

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

export default async function SuratJalanFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const dict = await getDict();
  const t = dict.warehouse;
  const r = dict.reports;
  const note = await getDeliveryNoteForPrint(id);
  if (!note) notFound();

  const sale = note.sale;

  const copies = [
    { per: r.forCustomer, original: true },
    { per: r.forArchive, original: false },
    { per: r.forWarehouse, original: false },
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
        <p className="text-sm font-bold uppercase">{t.deliveryNote}</p>
        <div className="text-right">
          <p className="font-mono font-semibold">{note.number}</p>
          <p className="text-muted-foreground">{note.date.toLocaleDateString("id-ID")}</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 border-y py-1">
        <div>
          <span className="text-muted-foreground">{t.recipient}: </span>
          <span className="font-medium">{sale.customer.name}</span>
          {sale.customer.address && (
            <span className="text-muted-foreground"> — {sale.customer.address}</span>
          )}
        </div>
        <div className="text-right">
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

      <table className="w-full border-collapse text-[10px] [&_td]:border [&_td]:px-1 [&_td]:py-0.5 [&_th]:border [&_th]:px-1 [&_th]:py-0.5">
        <thead>
          <tr className="text-left">
            <th className="w-6">#</th>
            <th>{t.item}</th>
            <th className="w-20 text-right">{t.qty}</th>
          </tr>
        </thead>
        <tbody>
          {sale.lines.map((line, i) => (
            <tr key={line.id}>
              <td>{i + 1}</td>
              <td>
                <span className="font-mono">{line.product.sku}</span> — {line.product.name}
              </td>
              <td className="text-right">{fmtQty(Number(line.quantity))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {note.notes && (
        <p>
          <span className="text-muted-foreground">{t.notes}: </span>
          {note.notes}
        </p>
      )}

      <div className="grid grid-cols-3 gap-3 pt-5 text-center">
        {[t.signWarehouse, t.signDriver, t.signReceiver].map((label) => (
          <div key={label}>
            <div className="mb-0.5 border-b pb-6" />
            <p className="text-muted-foreground">{label}</p>
          </div>
        ))}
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
