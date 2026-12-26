import { notFound } from "next/navigation";
import { PurchaseForm } from "@/components/purchases/purchase-form";
import { getDict } from "@/lib/i18n/server";
import { loadPurchaseFormLists } from "@/server/services/purchase-form.service";
import { getPurchase } from "@/server/services/purchases.service";

export default async function EditPurchasePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, purchase] = await Promise.all([getDict(), getPurchase(id)]);
  if (!purchase) notFound();

  const lists = await loadPurchaseFormLists(purchase);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.purchases.editPurchase}</h1>
      {purchase.landedCosts.length > 0 && (
        <p className="max-w-3xl rounded-md border border-warning/50 bg-warning/10 p-4 text-sm">
          {dict.purchases.lockedByImportCosts}
        </p>
      )}
      <PurchaseForm
        {...lists}
        purchase={{
          id: purchase.id,
          values: {
            date: purchase.date,
            dueDate: purchase.dueDate ?? undefined,
            supplierId: purchase.supplierId,
            paymentAccountId: purchase.paymentAccountId,
            reference: purchase.reference ?? "",
            lines: purchase.lines.map((l) => ({
              productId: l.productId,
              quantity: Number(l.quantity),
              unitCost: Number(l.unitCost),
            })),
          },
        }}
      />
    </div>
  );
}
