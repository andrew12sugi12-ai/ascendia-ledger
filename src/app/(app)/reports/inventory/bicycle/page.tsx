import { InventoryReport } from "@/components/reports/inventory-report";
import { getDict } from "@/lib/i18n/server";
import { isBicycleItem } from "@/lib/inventory-scope";
import { listProducts } from "@/server/services/products.service";

export default async function BicycleInventoryReportPage() {
  const [dict, products] = await Promise.all([getDict(), listProducts()]);
  return (
    <InventoryReport
      title={dict.reports.inventoryBicycleTitle}
      products={products.filter(isBicycleItem)}
    />
  );
}
