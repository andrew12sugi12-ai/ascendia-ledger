import Link from "next/link";
import { PurchaseOrderStatus } from "@/components/purchases/order-status";
import { PortButton } from "@/components/purchases/port-button";
import { formatIDR, formatNumber } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { isExpected } from "@/lib/purchase-order";
import type { listWaitingOrders } from "@/server/services/purchase-orders.service";

/** Purchases whose goods haven't (all) arrived, above the ones that did. */
export function WaitingGoods({
  orders,
  dict,
}: {
  orders: Awaited<ReturnType<typeof listWaitingOrders>>;
  dict: Dict;
}) {
  const t = dict.po;
  if (orders.length === 0) return null;
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <div>
        <h2 className="font-medium">{t.waitingTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.waitingHelp}</p>
      </div>
      <ul className="divide-y border-t">
        {orders.map((o) => (
          <li
            key={o.id}
            className="flex flex-col gap-3 py-3 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Link href={`/purchases/orders/${o.id}`} className="font-medium hover:underline">
                  {o.supplier}
                </Link>
                <PurchaseOrderStatus {...o} dict={dict} />
              </p>
              <p className="text-sm text-muted-foreground">
                {[
                  o.number,
                  o.arrived > 0
                    ? fill(t.arrivedOf, {
                        n: formatNumber(o.arrived),
                        total: formatNumber(o.ordered),
                      })
                    : fill(t.pieces, { n: formatNumber(o.ordered) }),
                  o.expectedDate &&
                    fill(t.expectedOn, { date: o.expectedDate.toLocaleDateString("id-ID") }),
                  o.deposit > 0 && fill(t.depositPaid, { amount: formatIDR(o.deposit) }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <span className="mr-auto font-medium tabular-nums">{formatIDR(o.total)}</span>
              {isExpected(o.status) && !o.atPort && (
                <PortButton
                  orderId={o.id}
                  name={`${o.number}: ${o.supplier}`}
                  expectedDate={o.expectedDate}
                />
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
