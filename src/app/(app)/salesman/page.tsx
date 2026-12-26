import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listActiveCustomers } from "@/server/services/customers.service";
import { listSellableProducts } from "@/server/services/products.service";
import { listActiveSalesmen } from "@/server/services/salesmen.service";
import { listMyOrders } from "@/server/services/orders.service";
import { SalesmanOrderForm } from "@/components/salesman/order-form";
import { ItemsButton } from "@/components/warehouse/items-button";
import { StatCard } from "@/components/dashboard/cards";
import { formatIDR, formatIDRCompact } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { Banknote, ClipboardList, Clock, Truck } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const STATUS_VARIANT: Record<string, "secondary" | "default" | "destructive" | "outline"> = {
  PENDING: "secondary",
  APPROVED: "default",
  REJECTED: "destructive",
  DELIVERED: "outline",
};

export default async function SalesmanPage() {
  const session = await auth();
  const user = session?.user;
  if (!user) redirect("/login");

  const dict = await getDict();
  const t = dict.salesman;

  const [customers, products, salesmen, myOrders] = await Promise.all([
    listActiveCustomers(),
    listSellableProducts(),
    listActiveSalesmen(),
    listMyOrders(user.id),
  ]);

  const productOpts = products.map((p) => {
    let available: number;
    if (p.components.length > 0) {
      available = Math.min(
        ...p.components.map((c) => {
          const compAvail = Number(c.component.quantityOnHand) - Number(c.component.reservedQty);
          return Math.floor(compAvail / Number(c.quantity));
        })
      );
    } else {
      available = Number(p.quantityOnHand) - Number(p.reservedQty);
    }
    return {
      id: p.id,
      sku: p.sku,
      name: p.name,
      unitPrice: Number(p.unitPrice),
      available: Number.isFinite(available) ? available : 0,
    };
  });

  const statusLabel = (s: string) =>
    s === "PENDING" ? t.pending : s === "APPROVED" ? t.approved : s === "REJECTED" ? t.rejected : s === "DELIVERED" ? t.delivered : s;

  // --- My performance this month (derived from my own orders) ---
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const ordersThisMonth = myOrders.filter((o) => new Date(o.createdAt) >= monthStart);
  const salesThisMonth = ordersThisMonth
    .filter((o) => o.status === "APPROVED" || o.status === "DELIVERED")
    .reduce((sum, o) => sum + Number(o.totalAmount), 0);
  const pendingCount = myOrders.filter((o) => o.status === "PENDING").length;
  const awaitingDeliveryCount = myOrders.filter((o) => o.status === "APPROVED").length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t.salesMonth}
          value={formatIDRCompact(salesThisMonth)}
          icon={Banknote}
          tint="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
        <StatCard
          label={t.ordersMonth}
          value={String(ordersThisMonth.length)}
          icon={ClipboardList}
          tint="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        />
        <StatCard
          label={t.pendingApproval}
          value={String(pendingCount)}
          icon={Clock}
          tint="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        />
        <StatCard
          label={t.awaitingDelivery}
          value={String(awaitingDeliveryCount)}
          icon={Truck}
          tint="bg-violet-500/10 text-violet-600 dark:text-violet-400"
        />
      </div>

      <SalesmanOrderForm
        customers={customers.map((c) => ({ id: c.id, label: c.name }))}
        products={productOpts}
        salesmen={salesmen.map((s) => ({ id: s.id, label: s.name }))}
      />

      <div className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t.myOrdersTitle}</h2>
          <p className="text-sm text-muted-foreground">{t.myOrdersHelp}</p>
        </div>
        {myOrders.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t.noOrders}
          </p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.date}</TableHead>
                  <TableHead>{t.customer}</TableHead>
                  <TableHead>{t.items}</TableHead>
                  <TableHead className="text-right">{t.total}</TableHead>
                  <TableHead>{t.status}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {myOrders.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>{new Date(o.createdAt).toLocaleDateString("id-ID")}</TableCell>
                    <TableCell>{o.customer.name}</TableCell>
                    <TableCell>
                      <ItemsButton
                        title={o.customer.name}
                        buttonLabel={`${o.lines.length} ${t.items}`}
                        qtyLabel={dict.warehouse.qty}
                        items={o.lines.map((l) => ({
                          sku: l.product.sku,
                          name: l.product.name,
                          qty: Number(l.quantity),
                        }))}
                      />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(o.totalAmount))}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANT[o.status] ?? "secondary"}>{statusLabel(o.status)}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
