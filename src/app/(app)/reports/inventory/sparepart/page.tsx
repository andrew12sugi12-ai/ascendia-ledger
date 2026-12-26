import { InventoryReport } from "@/components/reports/inventory-report";
import { getDict } from "@/lib/i18n/server";
import { isSparepartItem } from "@/lib/inventory-scope";
import { listProducts } from "@/server/services/products.service";

export default async function SparepartInventoryReportPage() {
  const [dict, products] = await Promise.all([getDict(), listProducts()]);
  return (
    <InventoryReport
      title={dict.reports.inventorySparepartTitle}
      products={products.filter(isSparepartItem)}
    />
  );
}
