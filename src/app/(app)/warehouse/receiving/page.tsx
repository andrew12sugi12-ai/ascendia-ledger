import { auth } from "@/auth";
import { CheckInTable } from "@/components/warehouse/check-in-table";
import { IncomingOrders } from "@/components/warehouse/incoming-orders";
import { getDict } from "@/lib/i18n/server";
import { listExpectedOrders } from "@/server/services/purchase-orders.service";
import { listReceiving } from "@/server/services/warehouse.service";

export default async function ReceivingPage() {
  const [dict, session, orders, purchases] = await Promise.all([
    getDict(),
    auth(),
    listExpectedOrders(),
    listReceiving(),
  ]);
  const t = dict.warehouse;
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold tracking-tight">{t.receivingTitle}</h1>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-medium">{t.incomingTitle}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.incomingHelp}</p>
        </div>
        <IncomingOrders
          orders={orders}
          // The accountant may look, but the warehouse does the counting.
          mayReceive={session?.user.role !== "BOOKKEEPER"}
          dict={dict}
        />
      </section>
      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-medium">{t.boughtTitle}</h2>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.receivingHelp}</p>
        </div>
        <CheckInTable
          kind="purchase"
          rows={purchases.map((p) => ({
            party: p.supplier.name,
            number: p.reference ?? p.purchaseOrder?.number ?? null,
            doc: p,
          }))}
          empty={t.nothingToReceive}
        />
      </section>
    </div>
  );
}
