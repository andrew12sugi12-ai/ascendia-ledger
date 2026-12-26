import { AlertTriangle } from "lucide-react";
import { ApprovalActions } from "@/components/salesman/approval-actions";
import { ExpenseRequestActions } from "@/components/salesman/expense-request-actions";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CREDIT_REASON_TEXT, creditProblems, type CreditSnapshot } from "@/lib/credit";
import { formatIDR } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { accountOption, listCashBankAccounts } from "@/server/services/accounts.service";
import { getCreditSnapshotMap } from "@/server/services/credit.service";
import { listPendingExpenseRequests } from "@/server/services/expense-requests.service";
import { listPendingOrders } from "@/server/services/orders.service";

type Order = Awaited<ReturnType<typeof listPendingOrders>>[number];

const day = (d: Date) => d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta" });
const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

/** Everything a decision needs: what is ordered, at what price, and who owes what. */
function OrderCard({ order, credit, dict }: { order: Order; credit: CreditSnapshot; dict: Dict }) {
  const t = dict.approvals;
  const total = order.net + order.ppn;
  // This order is one of the waiting ones the snapshot already counts.
  const problems = creditProblems(credit, 0);
  const others = credit.pendingOrders - total;
  const totals: [string, number][] = [
    ...(order.discount > 0
      ? ([
          [dict.sales.subtotal, order.net + order.discount],
          [
            dict.sales.discountLine + (order.discountPct === null ? "" : ` ${qty(order.discountPct)}%`),
            -order.discount,
          ],
        ] as [string, number][])
      : []),
    ...(order.ppn > 0 ? [[dict.sales.ppnLine, order.ppn] as [string, number]] : []),
  ];
  const debt: [string, string][] = [
    credit.receivable < 0
      ? [dict.credit.advance, formatIDR(-credit.receivable)]
      : [t.oweNow, formatIDR(credit.receivable)],
    ...(others > 0.005 ? [[t.otherOrders, formatIDR(others)] as [string, string]] : []),
    [t.limit, credit.creditLimit > 0 ? formatIDR(credit.creditLimit) : dict.credit.noLimit],
  ];

  return (
    <article className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="font-medium">{order.customer.name}</h2>
          <p className="text-sm text-muted-foreground">
            {[
              day(order.createdAt),
              order.customer.city,
              order.salesman && `${t.salesman}: ${order.salesman}`,
              order.customerPo && `PO ${order.customerPo}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <p className="text-lg font-semibold tabular-nums">{formatIDR(total)}</p>
      </header>

      <div className="px-4 py-2">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-0">{t.items}</TableHead>
              <TableHead className="text-right">{dict.common.quantity}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.price}</TableHead>
              <TableHead className="hidden text-right md:table-cell">
                {dict.purchases.lineTotal}
              </TableHead>
              <TableHead className="pr-0 text-right" title={t.stockLeftHelp}>
                {t.stockLeft}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.lines.map((l) => {
              const below = l.unitPrice < l.listPrice - 0.005;
              const price = (
                <>
                  {formatIDR(l.unitPrice)}
                  {below && (
                    <span className="block text-xs text-warning">
                      {fill(t.listPrice, { price: formatIDR(l.listPrice) })}
                    </span>
                  )}
                </>
              );
              return (
                <TableRow key={l.id}>
                  <TableCell className="pl-0 whitespace-normal">
                    {l.name}
                    <span className="block text-xs text-muted-foreground">{l.sku}</span>
                    <span className="block text-xs tabular-nums sm:hidden">{price}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{qty(l.quantity)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {price}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatIDR(l.lineTotal)}
                  </TableCell>
                  <TableCell className="pr-0 text-right tabular-nums">{qty(l.stockLeft)}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {totals.length > 0 && (
          <dl className="ml-auto max-w-xs space-y-0.5 py-2 text-sm">
            {[...totals, [dict.common.total, total] as [string, number]].map(([label, amount]) => (
              <div key={label} className="flex justify-between gap-4 last:font-medium">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="tabular-nums">{formatIDR(amount)}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <footer
        className={cn(
          "flex flex-wrap items-end justify-between gap-4 rounded-b-xl border-t px-4 py-3",
          problems.length > 0 && "bg-warning/10"
        )}
      >
        <div className="min-w-0 space-y-2 text-sm">
          <dl className="flex flex-wrap gap-x-6 gap-y-1">
            {debt.map(([label, value]) => (
              <div key={label} className="flex gap-1.5">
                <dt className="text-muted-foreground">{label}:</dt>
                <dd className="font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {problems.length > 0 && (
            <p className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                <span className="font-medium">{t.creditWarning}</span>{" "}
                {problems.map((p) => dict.credit[CREDIT_REASON_TEXT[p]]).join(" ")}
              </span>
            </p>
          )}
        </div>
        <div className="ml-auto">
          <ApprovalActions saleId={order.id} />
        </div>
      </footer>
    </article>
  );
}

export default async function ApprovalsPage() {
  const [dict, orders, claims, accounts, credit] = await Promise.all([
    getDict(),
    listPendingOrders(),
    listPendingExpenseRequests(),
    listCashBankAccounts(),
    getCreditSnapshotMap(),
  ]);
  const t = dict.approvals;
  const te = dict.expenseReq;
  const accountOptions = accounts.map(accountOption);

  return (
    <div className="space-y-8">
      <section className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        {orders.length === 0 && (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {t.none}
          </p>
        )}
        {orders.map((o) => (
          <OrderCard key={o.id} order={o} credit={credit[o.customerId]} dict={dict} />
        ))}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{te.pendingTitle}</h2>
          <p className="text-sm text-muted-foreground">{te.pendingSubtitle}</p>
        </div>
        {claims.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {te.pendingNone}
          </p>
        ) : (
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{dict.common.description}</TableHead>
                <TableHead className="text-right">{dict.common.amount}</TableHead>
                <TableHead>{te.proof}</TableHead>
                <TableHead className="text-right">{dict.common.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {claims.map((r) => {
                const date = r.date.toLocaleDateString("id-ID");
                const from = r.submittedByRole
                  ? `${r.submittedBy} (${dict.roles[r.submittedByRole]})`
                  : r.submittedBy;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="max-sm:hidden">{date}</TableCell>
                    <TableCell className="whitespace-normal">
                      <p className="font-medium">{r.description}</p>
                      <p className="text-xs text-muted-foreground">
                        <span className="sm:hidden">{date} · </span>
                        {from} · {dict.expenses.categories[r.category]}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums max-sm:self-start">
                      {formatIDR(r.amount)}
                    </TableCell>
                    <TableCell className="whitespace-normal max-sm:col-span-2">
                      {r.hasProof ? (
                        <a
                          href={`/api/attachments/expense-requests/${r.id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2"
                        >
                          {te.viewProof}
                        </a>
                      ) : r.status !== "NEEDS_PROOF" ? (
                        <span className="text-muted-foreground">{te.noProof}</span>
                      ) : null}
                      {r.status === "NEEDS_PROOF" && (
                        <div>
                          <Badge variant="outline">{te.waitingProof}</Badge>
                          {r.rejectReason && (
                            <p className="mt-1 text-xs text-muted-foreground">“{r.rejectReason}”</p>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="max-sm:col-span-2">
                      <ExpenseRequestActions
                        id={r.id}
                        requestedAmount={r.amount}
                        accounts={accountOptions}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
