import { NewPurchase } from "@/components/purchases/new-purchase";
import { getDict } from "@/lib/i18n/server";
import { businessToday } from "@/lib/report-dates";
import { loadPurchaseFormLists } from "@/server/services/purchase-form.service";
import { listExpectedOrders } from "@/server/services/purchase-orders.service";

export default async function NewPurchasePage() {
  const [dict, lists, orders] = await Promise.all([
    getDict(),
    loadPurchaseFormLists(),
    listExpectedOrders(),
  ]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.purchases.newPurchase}</h1>
      <NewPurchase
        {...lists}
        start={{
          supplierId: "",
          date: businessToday(),
          lines: [{ productId: "", quantity: 1, unitCost: 0 }],
        }}
        openOrders={orders.map(({ id, number, supplierId }) => ({ id, number, supplierId }))}
      />
    </div>
  );
}
