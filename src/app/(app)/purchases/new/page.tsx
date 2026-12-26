import { PurchaseForm } from "@/components/purchases/purchase-form";
import { getDict } from "@/lib/i18n/server";
import { loadPurchaseFormLists } from "@/server/services/purchase-form.service";

export default async function NewPurchasePage() {
  const [dict, lists] = await Promise.all([getDict(), loadPurchaseFormLists()]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.purchases.newPurchase}</h1>
      <PurchaseForm {...lists} />
    </div>
  );
}
