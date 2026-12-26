import { notFound, redirect } from "next/navigation";
import { SaleForm } from "@/components/sales/sale-form";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { isPosted } from "@/server/sale-status";
import { loadSaleFormLists } from "@/server/services/sale-form.service";
import { getSale } from "@/server/services/sales.service";

export default async function EditSalePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, sale] = await Promise.all([getDict(), getSale(id)]);
  if (!sale) notFound();
  if (!isPosted(sale.status)) redirect(`/sales/${sale.id}`);

  const lists = await loadSaleFormLists(sale);
  const note = sale.deliveryNotes[0];
  const locked = sale.salesReturns.length > 0
    ? dict.sales.lockedByReturn
    : note && fill(dict.sales.lockedByDelivery, { number: note.number });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.sales.editSale}</h1>
      {locked && (
        <p className="max-w-3xl rounded-md border border-warning/50 bg-warning/10 p-4 text-sm">
          {locked}
        </p>
      )}
      <SaleForm
        {...lists}
        sale={{
          id: sale.id,
          owed:
            sale.paymentAccountId === lists.arAccountId
              ? Number(sale.totalAmount) + Number(sale.ppnAmount)
              : 0,
          values: {
            date: sale.date,
            dueDate: sale.dueDate ?? undefined,
            customerId: sale.customerId,
            salesmanId: sale.salesmanId ?? "",
            paymentAccountId: sale.paymentAccountId,
            reference: sale.reference ?? "",
            customerPo: sale.customerPo ?? "",
            isPpn: sale.isPpn,
            fakturNumber: sale.fakturNumber ?? "",
            discountRatePct: sale.discountRatePct == null ? undefined : Number(sale.discountRatePct),
            discountAmount: Number(sale.discountAmount) || undefined,
            lines: sale.lines.map((l) => ({
              productId: l.productId,
              quantity: Number(l.quantity),
              unitPrice: Number(l.unitPrice),
            })),
          },
        }}
      />
    </div>
  );
}
