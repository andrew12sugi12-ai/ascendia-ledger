import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listPendingOrders } from "@/server/services/orders.service";
import { ApprovalActions } from "@/components/salesman/approval-actions";
import { ItemsButton } from "@/components/warehouse/items-button";
import { formatIDR } from "@/lib/currency";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function ApprovalsPage() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user) redirect("/login");
  if (role !== "ADMIN" && role !== "BOOKKEEPER") redirect("/dashboard");

  const dict = await getDict();
  const t = dict.approvals;
  const orders = await listPendingOrders();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      {orders.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.none}
        </p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{t.customer}</TableHead>
                <TableHead>{t.salesman}</TableHead>
                <TableHead>{t.items}</TableHead>
                <TableHead className="text-right">{t.total}</TableHead>
                <TableHead className="text-right">{dict.common.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((o) => (
                <TableRow key={o.id}>
                  <TableCell>{new Date(o.createdAt).toLocaleDateString("id-ID")}</TableCell>
                  <TableCell>{o.customer.name}</TableCell>
                  <TableCell>{o.salesman?.name ?? "—"}</TableCell>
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
                    <ApprovalActions saleId={o.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
