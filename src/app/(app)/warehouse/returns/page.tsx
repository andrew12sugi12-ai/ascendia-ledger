import { CheckInTable } from "@/components/warehouse/check-in-table";
import { getDict } from "@/lib/i18n/server";
import { listReturnsForWarehouse } from "@/server/services/warehouse.service";

// Goods coming back from tokos. What the warehouse counts here goes into stock and
// is taken off what the toko owes.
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
          doc: {
            ...r,
            pending: r.revenueJournalEntryId === null,
            lines: r.lines.map((l) => ({ ...l, quantity: l.announcedQty ?? l.quantity })),
          },
        }))}
        empty={t.nothingReturns}
      />
    </div>
  );
}
