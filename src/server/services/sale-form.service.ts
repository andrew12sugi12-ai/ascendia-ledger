import { accountOption, listSettlementAccounts } from "@/server/services/accounts.service";
import { getCreditSnapshotMap } from "@/server/services/credit.service";
import { listActiveCustomers } from "@/server/services/customers.service";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";
import { listSellableProducts } from "@/server/services/products.service";
import type { getSale } from "@/server/services/sales.service";
import { listActiveSalesmen } from "@/server/services/salesmen.service";

type SaleToEdit = NonNullable<Awaited<ReturnType<typeof getSale>>>;

/**
 * Everything the sale form lets you choose from. A sale that is being edited keeps
 * its own customer, products and salesman, even when those are no longer active,
 * and its own goods count as available: saving puts them back first.
 */
export async function loadSaleFormLists(sale?: SaleToEdit) {
  const sold = new Map<string, number>();
  for (const l of sale?.lines ?? []) {
    sold.set(l.productId, (sold.get(l.productId) ?? 0) + Number(l.quantity));
  }
  const [customers, accounts, products, creditMap, salesmen] = await Promise.all([
    listActiveCustomers(sale?.customerId),
    listSettlementAccounts("sale", sale?.paymentAccountId),
    listSellableProducts([...sold.keys()]),
    getCreditSnapshotMap(),
    listActiveSalesmen(sale?.salesmanId),
  ]);
  return {
    customers: customers.map((c) => ({ id: c.id, label: c.name, hint: c.city ?? undefined })),
    accounts: accounts.map(accountOption),
    products: products.map((p) => ({
      id: p.id,
      label: `${p.sku} — ${p.name}`,
      price: p.unitPrice,
      available: p.available + (sold.get(p.id) ?? 0),
    })),
    salesmen: salesmen.map((s) => ({ id: s.id, label: s.name })),
    customerSalesman: Object.fromEntries(
      customers.flatMap((c) => (c.salesmanId ? [[c.id, c.salesmanId]] : []))
    ),
    creditMap,
    arAccountId: accounts.find((a) => a.code === POSTING_ACCOUNTS.receivable.code)?.id,
  };
}
