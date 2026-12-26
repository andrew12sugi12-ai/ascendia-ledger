import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listPendingOrders } from "@/server/services/orders.service";
import { listPendingExpenseRequests } from "@/server/services/expense-requests.service";
import { listCashBankAccounts } from "@/server/services/accounts.service";
import { ApprovalActions } from "@/components/salesman/approval-actions";
import { ExpenseRequestActions } from "@/components/salesman/expense-request-actions";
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
  const te = dict.expenseReq;
  const [orders, expenseRequests, cashAccounts] = await Promise.all([
    listPendingOrders(),
    listPendingExpenseRequests(),
    listCashBankAccounts(),
  ]);
  const accountOpts = cashAccounts.map((a) => ({ id: a.id, label: `${a.code} — ${a.name}` }));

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
                  <TableCell className="text-right tabular-nums">
                    {formatIDR(Number(o.totalAmount))}
                    {Number(o.discountAmount) > 0 && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        potongan −{formatIDR(Number(o.discountAmount))}
                        {o.discountRatePct != null ? ` (${Number(o.discountRatePct)}%)` : ""}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <ApprovalActions saleId={o.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <div className="space-y-2">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{te.pendingTitle}</h2>
          <p className="text-sm text-muted-foreground">{te.pendingSubtitle}</p>
        </div>
        {expenseRequests.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {te.pendingNone}
          </p>
        ) : (
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.date}</TableHead>
                  <TableHead>{te.submittedBy}</TableHead>
                  <TableHead>{dict.common.description}</TableHead>
                  <TableHead>{te.category}</TableHead>
                  <TableHead className="text-right">{t.total}</TableHead>
                  <TableHead>{te.proof}</TableHead>
                  <TableHead className="text-right">{dict.common.actions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenseRequests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">
                      {new Date(r.date).toLocaleDateString("id-ID")}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span>{r.submittedBy}</span>
                        {r.submittedByRole && (
                          <span className="text-xs text-muted-foreground">{r.submittedByRole}</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{r.description}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {dict.expenses.categories[r.category as keyof typeof dict.expenses.categories] ?? r.category}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(r.amount)}</TableCell>
                    <TableCell>
                      {r.hasProof ? (
                        <a
                          href={`/api/attachments/expense-requests/${r.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm underline underline-offset-2"
                        >
                          {te.viewProof}
                        </a>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <ExpenseRequestActions id={r.id} requestedAmount={r.amount} accounts={accountOpts} />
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
