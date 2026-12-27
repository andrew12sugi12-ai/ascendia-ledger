import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { SalesmanOrderForm } from "@/components/salesman/order-form";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ItemsButton } from "@/components/warehouse/items-button";
import { formatIDR } from "@/lib/currency";
import { getDict } from "@/lib/i18n/server";
import { listActiveCustomers } from "@/server/services/customers.service";
import { listMyOrders } from "@/server/services/orders.service";
import { listSellableProducts } from "@/server/services/products.service";
import { listActiveSalesmen } from "@/server/services/salesmen.service";

export default async function SalesmanOrdersPage() {
  const user = (await auth())?.user;
  if (!user) redirect("/login");

  const dict = await getDict();
  const t = dict.salesman;
  const isAdmin = user.role === "ADMIN";
  const [customers, products, salesmen, orders] = await Promise.all([
    listActiveCustomers(),
    listSellableProducts(),
    isAdmin ? listActiveSalesmen() : undefined,
    listMyOrders(user.id),
  ]);

  const statuses = {
    PENDING: { label: t.pending, variant: "secondary" },
    APPROVED: { label: t.approved, variant: "default" },
    REJECTED: { label: t.rejected, variant: "destructive" },
    DELIVERED: { label: t.delivered, variant: "outline" },
  } as const;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <SalesmanOrderForm
        customers={customers.map((c) => ({ id: c.id, label: c.name, hint: c.city ?? undefined }))}
        products={products.map((p) => ({
          id: p.id,
          label: `${p.sku} — ${p.name}`,
          price: p.unitPrice,
          available: p.available,
        }))}
        salesmen={salesmen?.map((s) => ({ id: s.id, label: s.name }))}
      />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{t.myOrdersTitle}</h2>
          <p className="text-sm text-muted-foreground">{t.myOrdersHelp}</p>
        </div>
        <Table cards>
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
            {orders.map((o) => {
              const date = o.createdAt.toLocaleDateString("id-ID");
              const status = statuses[o.status];
              const numbers = [o.invoiceNo, o.customerPo && `PO ${o.customerPo}`]
                .filter(Boolean)
                .join(" · ");
              return (
                <TableRow key={o.id} id={o.id} className="scroll-mt-20 target:bg-primary/10">
                  <TableCell className="max-sm:hidden">{date}</TableCell>
                  <TableCell className="whitespace-normal">
                    <p className="font-medium">{o.customer.name}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="sm:hidden">
                        {date}
                        {numbers && " · "}
                      </span>
                      {numbers}
                    </p>
                  </TableCell>
                  <TableCell>
                    <ItemsButton
                      title={o.customer.name}
                      items={o.lines.map((l) => ({ ...l.product, qty: Number(l.quantity) }))}
                    />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatIDR(o.totalAmount.plus(o.ppnAmount))}
                    {o.isPpn && (
                      <span className="block text-xs text-muted-foreground">{t.withPpn}</span>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <Badge variant={status.variant}>{status.label}</Badge>
                    {o.rejectReason && (
                      <p className="mt-1 text-xs text-muted-foreground">{o.rejectReason}</p>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {orders.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  {t.noOrders}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
