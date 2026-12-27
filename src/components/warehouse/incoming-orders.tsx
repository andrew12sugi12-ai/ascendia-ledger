import { PurchaseOrderStatus } from "@/components/purchases/order-status";
import { ConfirmReceipt } from "@/components/warehouse/confirm-receipt";
import { ItemsButton } from "@/components/warehouse/items-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import type { listExpectedOrders } from "@/server/services/purchase-orders.service";

const day = (date: Date) => date.toLocaleDateString("id-ID");

/** What was bought and still has to reach the warehouse. Quantities only, no prices. */
export function IncomingOrders({
  orders,
  mayReceive,
  dict,
}: {
  orders: Awaited<ReturnType<typeof listExpectedOrders>>;
  mayReceive: boolean;
  dict: Dict;
}) {
  const t = dict.warehouse;
  return (
    <Table cards>
      <TableHeader>
        <TableRow>
          <TableHead>{t.expected}</TableHead>
          <TableHead>{t.supplier}</TableHead>
          <TableHead>{t.itemsTitle}</TableHead>
          <TableHead>{t.status}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((o) => {
          const expected = o.expectedDate ? day(o.expectedDate) : t.noDateYet;
          return (
            <TableRow key={o.id}>
              <TableCell className="max-sm:hidden">{expected}</TableCell>
              <TableCell className="whitespace-normal">
                <p className="font-medium">{o.supplier}</p>
                <p className="text-xs text-muted-foreground">{o.number}</p>
                <p className="text-sm sm:hidden">
                  {t.expected}: {expected}
                </p>
              </TableCell>
              <TableCell>
                <ItemsButton
                  title={`${o.supplier} · ${o.number}`}
                  items={o.items.map((i) => ({
                    sku: i.sku,
                    name: i.name,
                    qty: i.ordered,
                    arrived: o.arrived > 0 ? i.arrived : null,
                  }))}
                />
              </TableCell>
              <TableCell className="whitespace-normal">
                <PurchaseOrderStatus {...o} dict={dict} />
                {o.atPort && o.portDate && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fill(t.atPortSince, { date: day(o.portDate) })}
                  </p>
                )}
                {o.arrived > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {fill(dict.po.arrivedOf, {
                      n: o.arrived.toLocaleString("id-ID"),
                      total: o.ordered.toLocaleString("id-ID"),
                    })}
                  </p>
                )}
              </TableCell>
              <TableCell className="text-right">
                {mayReceive && (
                  <ConfirmReceipt
                    // Starts again with what is left once a part has arrived.
                    key={o.arrived}
                    id={o.id}
                    kind="order"
                    lines={o.items
                      .filter((i) => i.left > 0)
                      .map((i) => ({ id: i.productId, sku: i.sku, name: i.name, qty: i.left }))}
                  />
                )}
              </TableCell>
            </TableRow>
          );
        })}
        {orders.length === 0 && (
          <TableRow>
            <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
              {t.noIncoming}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
