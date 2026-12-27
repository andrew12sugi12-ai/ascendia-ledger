"use server";

import { requireRole, run } from "@/server/action";
import { getLastPrices } from "@/server/services/last-prices.service";

/** For the forms of a sale and an order, once the toko is chosen. */
export async function lastPricesAction(customerId: string, exceptSaleId?: string) {
  return run(async () => {
    await requireRole("ADMIN", "BOOKKEEPER", "SALESMAN");
    return getLastPrices(String(customerId), exceptSaleId);
  });
}
