import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getCustomerStatement } from "@/server/services/statement.service";
import { formatIDR } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/reports/print-button";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const st = await getCustomerStatement(id);
  const name = (st?.customer.name || id).replace(/[^\w.-]+/g, "-");
  return { title: `Tagihan-${name}` };
}

const dmy = (d: Date | null) =>
  d ? d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—";

export default async function StatementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const r = dict.reports;
  const { id } = await params;
  const st = await getCustomerStatement(id);
  if (!st) notFound();
  const now = Date.now();

  return (
    <div className="space-y-6 text-sm">
      <div className="flex justify-end print:hidden">
        <PrintButton />
      </div>

      <Letterhead
        companyName={r.companyName}
        address={r.companyAddress}
        phone={r.companyPhone}
        email={r.companyEmail}
        web={r.companyWeb}
      />

      <div className="flex items-start justify-between border-y py-3">
        <div>
          <p className="text-lg font-semibold uppercase">Surat Tagihan</p>
          <p className="text-xs text-muted-foreground">
            Rincian tagihan belum lunas per {st.asOf.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
          </p>
        </div>
        <div className="text-right">
          <p className="text-muted-foreground">Kepada:</p>
          <p className="font-medium">{st.customer.name}</p>
          {st.customer.address && <p className="text-xs text-muted-foreground">{st.customer.address}</p>}
          {st.customer.phone && <p className="text-xs text-muted-foreground">{st.customer.phone}</p>}
        </div>
      </div>

      <table className="w-full border-collapse text-sm [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1">
        <thead>
          <tr className="text-left">
            <th>No. Faktur</th>
            <th>Tanggal</th>
            <th>Jatuh Tempo</th>
            <th className="text-right">Sisa Tagihan</th>
          </tr>
        </thead>
        <tbody>
          {st.items.map((it, i) => {
            const overdue = !!it.dueDate && it.dueDate.getTime() < now;
            return (
              <tr key={i}>
                <td className="font-mono">{it.no}</td>
                <td>{dmy(it.date)}</td>
                <td className={overdue ? "text-red-600" : ""}>
                  {dmy(it.dueDate)}
                  {overdue ? " (lewat)" : ""}
                </td>
                <td className="text-right">{formatIDR(it.open)}</td>
              </tr>
            );
          })}
          {st.items.length === 0 && (
            <tr>
              <td colSpan={4} className="text-center text-muted-foreground">
                Tidak ada tagihan yang belum lunas.
              </td>
            </tr>
          )}
          {st.rebateCredits.map((rc, i) => (
            <tr key={`rc-${i}`} className="text-muted-foreground">
              <td colSpan={3} className="text-right">
                {rc.label} (potongan)
              </td>
              <td className="text-right">−{formatIDR(rc.amount)}</td>
            </tr>
          ))}
          <tr>
            <td colSpan={3} className="text-right font-semibold">
              Total Tagihan
            </td>
            <td className="text-right font-semibold">{formatIDR(st.total)}</td>
          </tr>
        </tbody>
      </table>

      <div className="rounded-md border bg-muted/30 p-3">
        <span className="text-muted-foreground">{r.terbilang}: </span>
        <span className="font-medium italic">{terbilangRupiah(st.total)}</span>
      </div>

      <p className="text-xs text-muted-foreground">
        Mohon pelunasan sesuai tanggal jatuh tempo masing-masing faktur. Abaikan surat ini bila
        pembayaran telah dilakukan. Terima kasih.
      </p>

      <div className="flex justify-end pt-6 text-center text-sm">
        <div>
          <p className="mb-16 text-muted-foreground">Hormat kami,</p>
          <p className="border-t pt-1">{r.companyName}</p>
        </div>
      </div>
    </div>
  );
}
