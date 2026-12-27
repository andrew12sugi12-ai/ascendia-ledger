import { notFound } from "next/navigation";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/warehouse/print-button";
import { formatIDR, formatNumber } from "@/lib/currency";
import { getDict } from "@/lib/i18n/server";
import { getPurchaseOrder } from "@/server/services/purchase-orders.service";

type Props = { params: Promise<{ id: string }> };

// The <title> is the file name the browser suggests for the PDF.
export async function generateMetadata({ params }: Props) {
  const order = await getPurchaseOrder((await params).id);
  return { title: order?.number ?? "PO" };
}

export default async function PurchaseOrderPrintPage({ params }: Props) {
  const [dict, order] = await Promise.all([getDict(), getPurchaseOrder((await params).id)]);
  if (!order) notFound();
  const t = dict.po;
  const { supplier } = order;
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-2 text-sm print:p-0">
      <div className="flex justify-end print:hidden">
        <PrintButton label={dict.warehouse.print} />
      </div>
      <Letterhead
        companyName={dict.reports.companyName}
        address={dict.reports.companyAddress}
        phone={dict.reports.companyPhone}
        email={dict.reports.companyEmail}
        web={dict.reports.companyWeb}
      />
      <div className="flex items-start justify-between gap-4">
        <p className="text-lg font-semibold uppercase">{t.printTitle}</p>
        <div className="text-right">
          <p className="font-mono text-base font-semibold">{order.number}</p>
          <p className="text-xs text-muted-foreground">{order.date.toLocaleDateString("id-ID")}</p>
        </div>
      </div>
      <div className="flex justify-between gap-4 border-y py-3">
        <div className="min-w-0">
          <p className="text-xs uppercase text-muted-foreground">{t.to}</p>
          <p className="font-medium">{supplier.name}</p>
          {supplier.address && (
            <p className="whitespace-pre-line text-xs text-muted-foreground">{supplier.address}</p>
          )}
        </div>
        {order.expectedDate && (
          <p className="shrink-0 text-right text-xs">
            <span className="block text-muted-foreground">{t.expected}</span>
            {order.expectedDate.toLocaleDateString("id-ID")}
          </p>
        )}
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b text-left">
            <th className="py-1.5 pr-2">{dict.purchases.product}</th>
            <th className="px-2 py-1.5 text-right">{dict.common.quantity}</th>
            <th className="px-2 py-1.5 text-right">{dict.products.unitCost}</th>
            <th className="py-1.5 pl-2 text-right">{dict.common.total}</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((line) => (
            <tr key={line.id} className="border-b align-top">
              <td className="py-1.5 pr-2">
                {line.product.name}
                <span className="block font-mono text-xs text-muted-foreground">
                  {line.product.sku}
                </span>
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatNumber(Number(line.quantity))}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">{formatIDR(line.unitCost)}</td>
              <td className="py-1.5 pl-2 text-right tabular-nums">
                {formatIDR(Number(line.quantity) * Number(line.unitCost))}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="py-2 pr-2" colSpan={3}>
              {dict.common.total}
            </td>
            <td className="py-2 pl-2 text-right tabular-nums">{formatIDR(order.total)}</td>
          </tr>
        </tfoot>
      </table>
      {order.notes && (
        <p className="whitespace-pre-line text-xs">
          <span className="text-muted-foreground">{t.notes}: </span>
          {order.notes}
        </p>
      )}
      <div className="ml-auto w-48 pt-10 text-center text-xs">
        <div className="mb-1 border-b pb-10" />
        <p className="text-muted-foreground">{t.signature}</p>
      </div>
    </div>
  );
}
