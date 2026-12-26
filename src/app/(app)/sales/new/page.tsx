import { SaleForm } from "@/components/sales/sale-form";
import { getDict } from "@/lib/i18n/server";
import { loadSaleFormLists } from "@/server/services/sale-form.service";

export default async function NewSalePage() {
  const [dict, lists] = await Promise.all([getDict(), loadSaleFormLists()]);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.sales.newSale}</h1>
      <SaleForm {...lists} />
    </div>
  );
}
