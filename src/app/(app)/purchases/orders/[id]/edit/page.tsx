import { notFound } from "next/navigation";
import { PurchaseOrderForm } from "@/components/purchases/order-form";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { loadPurchaseFormLists } from "@/server/services/purchase-form.service";
import { getPurchaseOrder } from "@/server/services/purchase-orders.service";

export default async function EditPurchaseOrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [dict, order] = await Promise.all([getDict(), getPurchaseOrder((await params).id)]);
  if (!order) notFound();
  const lists = await loadPurchaseFormLists(order);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">
        {fill(dict.po.editOrder, { number: order.number })}
      </h1>
      <PurchaseOrderForm
        orderId={order.id}
        suppliers={lists.suppliers}
        products={lists.products}
        defaultValues={{
          supplierId: order.supplierId,
          date: order.date,
          expectedDate: order.expectedDate ?? undefined,
          notes: order.notes ?? "",
          lines: order.lines.map((l) => ({
            productId: l.productId,
            quantity: Number(l.quantity),
            unitCost: Number(l.unitCost),
          })),
        }}
      />
    </div>
  );
}
