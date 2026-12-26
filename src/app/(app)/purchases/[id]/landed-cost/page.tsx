import { notFound } from "next/navigation";
import { LandedCostForm, type LandedGoods } from "@/components/purchases/landed-cost-form";
import { getDict } from "@/lib/i18n/server";
import { accountOption, listLandedCostOffsetAccounts } from "@/server/services/accounts.service";
import { getPurchase } from "@/server/services/purchases.service";

export default async function LandedCostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, purchase, accounts] = await Promise.all([
    getDict(),
    getPurchase(id),
    listLandedCostOffsetAccounts(),
  ]);
  if (!purchase) notFound();

  // One row per product, also when it is on several lines of the purchase.
  const goods = new Map<string, LandedGoods>();
  for (const { id: lineId, productId, product, quantity, lineTotal } of purchase.lines) {
    const row = goods.get(productId) ?? {
      productId,
      lineIds: [],
      sku: product.sku,
      name: product.name,
      value: 0,
      purchasedQty: 0,
      onHand: Number(product.quantityOnHand),
      unitCost: Number(product.unitCost),
    };
    row.lineIds.push(lineId);
    row.value += Number(lineTotal);
    row.purchasedQty += Number(quantity);
    goods.set(productId, row);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{dict.landedCost.title}</h1>
        <p className="text-sm text-muted-foreground">
          {[purchase.supplier.name, purchase.date.toLocaleDateString("id-ID"), purchase.reference]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      <LandedCostForm
        purchaseId={purchase.id}
        goods={[...goods.values()]}
        accounts={accounts.map(accountOption)}
      />
    </div>
  );
}
