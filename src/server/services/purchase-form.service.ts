import { accountOption, listSettlementAccounts } from "@/server/services/accounts.service";
import { listStockableProducts } from "@/server/services/products.service";
import { listActiveSuppliers } from "@/server/services/suppliers.service";

/** What a document that is being opened already uses. */
type InUse = {
  supplierId: string;
  paymentAccountId?: string;
  lines: { productId: string }[];
};

/**
 * Everything the forms for a purchase and an order let you choose from. One that is
 * being edited keeps its own supplier and products, even when no longer active.
 */
export async function loadPurchaseFormLists(document?: InUse) {
  const [suppliers, accounts, products] = await Promise.all([
    listActiveSuppliers(document?.supplierId),
    listSettlementAccounts("purchase", document?.paymentAccountId),
    listStockableProducts(document?.lines.map((l) => l.productId)),
  ]);
  return {
    suppliers: suppliers.map((s) => ({ id: s.id, label: s.name, leadDays: s.leadDays })),
    accounts: accounts.map(accountOption),
    products: products.map((p) => ({ id: p.id, label: `${p.sku} — ${p.name}` })),
  };
}
