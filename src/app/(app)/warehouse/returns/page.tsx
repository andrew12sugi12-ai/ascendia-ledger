import { CheckInTable } from "@/components/warehouse/check-in-table";
import { getDict } from "@/lib/i18n/server";
import { listReturnsForWarehouse } from "@/server/services/warehouse.service";

// Goods coming back from tokos, checked against the credit note. Stock and
// accounting were already posted when the return was recorded; a count that
// differs is reported for review, not applied.
export default async function WarehouseReturnsPage() {
  const [dict, returns] = await Promise.all([getDict(), listReturnsForWarehouse()]);
  const t = dict.warehouse;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.returnsTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.returnsReceivingHelp}</p>
      </div>
      <CheckInTable
        kind="return"
        rows={returns.map((r) => ({
          party: r.customer.name,
          number: r.number || r.id.slice(0, 8).toUpperCase(),
          doc: r,
        }))}
        empty={t.nothingReturns}
      />
    </div>
  );
}
