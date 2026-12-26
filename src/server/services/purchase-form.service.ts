import { accountOption, listSettlementAccounts } from "@/server/services/accounts.service";
import { listStockableProducts } from "@/server/services/products.service";
import type { getPurchase } from "@/server/services/purchases.service";
import { listActiveSuppliers } from "@/server/services/suppliers.service";

type PurchaseToEdit = NonNullable<Awaited<ReturnType<typeof getPurchase>>>;

/**
 * Everything the purchase form lets you choose from. A purchase that is being
 * edited keeps its own supplier and products, even when no longer active.
 */
export async function loadPurchaseFormLists(purchase?: PurchaseToEdit) {
  const [suppliers, accounts, products] = await Promise.all([
    listActiveSuppliers(purchase?.supplierId),
    listSettlementAccounts("purchase", purchase?.paymentAccountId),
    listStockableProducts(purchase?.lines.map((l) => l.productId)),
  ]);
  return {
    suppliers: suppliers.map((s) => ({ id: s.id, label: s.name })),
    accounts: accounts.map(accountOption),
    products: products.map((p) => ({ id: p.id, label: `${p.sku} — ${p.name}` })),
  };
}
