import { CheckInTable } from "@/components/warehouse/check-in-table";
import { getDict } from "@/lib/i18n/server";
import { listReceiving } from "@/server/services/warehouse.service";

export default async function ReceivingPage() {
  const [dict, purchases] = await Promise.all([getDict(), listReceiving()]);
  const t = dict.warehouse;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.receivingTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.receivingHelp}</p>
      </div>
      <CheckInTable
        kind="purchase"
        rows={purchases.map((p) => ({ party: p.supplier.name, number: p.reference, doc: p }))}
        empty={t.nothingToReceive}
      />
    </div>
  );
}
