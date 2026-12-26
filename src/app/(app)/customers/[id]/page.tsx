import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import Link from "next/link";
import { getCustomerDetail, getCustomerLedger } from "@/server/services/balances.service";
import { listCustomerRebates } from "@/server/services/rebate.service";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import { KartuLedger } from "@/components/contacts/kartu-ledger";
import { RebateManager, type RebateRow } from "@/components/rebates/rebate-manager";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DuePill } from "@/components/shared/due-pill";
import { daysUntil } from "@/lib/due";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const { id } = await params;
  const { customer, receivable, sales, payments, productSummary } =
    await getCustomerDetail(id);
  if (!customer) notFound();
  const [ledger, rebatesRaw] = await Promise.all([
    getCustomerLedger(id),
    listCustomerRebates(id),
  ]);
  const rebates: RebateRow[] = rebatesRaw.map((r) => ({
    id: r.id,
    year: r.year,
    quarter: r.quarter,
    basisAmount: Number(r.basisAmount),
    ratePct: r.ratePct != null ? Number(r.ratePct) : null,
    amount: Number(r.amount),
    status: r.status,
    note: r.note,
    appliedAt: r.appliedAt ? r.appliedAt.toISOString() : null,
  }));
  const now = new Date();
  const defaultQuarter = Math.floor(now.getMonth() / 3) + 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{customer.name}</h1>
          <p className="text-sm text-muted-foreground">
            {[customer.contactName, customer.phone, customer.email]
              .filter(Boolean)
              .join(" · ") || dict.common.noContactInfo}
          </p>
          {(customer.city || customer.province) && (
            <p className="text-sm text-muted-foreground">
              {[customer.city, customer.province].filter(Boolean).join(", ")}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <LinkButton
            href={`/payments/new?type=CUSTOMER_RECEIPT&customerId=${customer.id}`}
            variant="outline"
          >
            {dict.payments.recordPayment}
          </LinkButton>
          <LinkButton href={`/customers/${customer.id}/statement`} variant="outline">
            {dict.reports.openStatement}
          </LinkButton>
          <LinkButton href={`/customers/${customer.id}/edit`} variant="outline">
            {dict.common.edit}
          </LinkButton>
        </div>
      </div>

      <Card className="max-w-sm">
        <CardHeader>
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {receivable < 0 ? dict.contacts.customerAdvance : dict.contacts.outstandingReceivable}
          </CardTitle>
        </CardHeader>
        <CardContent className="text-2xl font-semibold">
          {formatIDR(Math.abs(receivable))}
        </CardContent>
      </Card>

      <KartuLedger
        title={dict.contacts.kartuPiutang}
        subtitle={`${dict.reports.companyName} · ${customer.name}`}
        entries={ledger.entries}
        balance={ledger.balance}
        exportHref={`/api/customers/${customer.id}/ledger/export`}
      />

      <RebateManager
        customerId={customer.id}
        rebates={rebates}
        defaultYear={now.getFullYear()}
        defaultQuarter={defaultQuarter}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{dict.contacts.productsPurchased}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.products.sku}</TableHead>
              <TableHead>{dict.purchases.product}</TableHead>
              <TableHead className="text-right">{dict.contacts.totalQty}</TableHead>
              <TableHead className="text-right">{dict.contacts.totalValue}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {productSummary.map((p) => (
              <TableRow key={p.sku}>
                <TableCell className="font-mono">{p.sku}</TableCell>
                <TableCell>{p.name}</TableCell>
                <TableCell className="text-right">{p.quantity}</TableCell>
                <TableCell className="text-right">{formatIDR(p.total)}</TableCell>
              </TableRow>
            ))}
            {productSummary.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="text-center text-muted-foreground">
                  {dict.contacts.noPurchasesYet}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{dict.contacts.salesHistory}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.common.date}</TableHead>
              <TableHead>{dict.contacts.dueColumn}</TableHead>
              <TableHead>{dict.common.reference}</TableHead>
              <TableHead>{dict.contacts.billedTo}</TableHead>
              <TableHead className="text-right">{dict.common.total}</TableHead>
              <TableHead className="text-right">{dict.common.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sales.map((s) => (
              <TableRow key={s.id}>
                <TableCell>
                  <Link href={`/sales/${s.id}`} className="underline-offset-2 hover:underline">
                    {s.date.toLocaleDateString("id-ID")}
                  </Link>
                </TableCell>
                <TableCell>
                  {s.dueDate ? (
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground">{s.dueDate.toLocaleDateString("id-ID")}</span>
                      {receivable > 0 && <DuePill days={daysUntil(s.dueDate)} />}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>{s.reference || "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {s.paymentAccount.code} — {s.paymentAccount.name}
                </TableCell>
                <TableCell className="text-right">{formatIDR(s.totalAmount)}</TableCell>
                <TableCell className="text-right">
                  <LinkButton href={`/sales/${s.id}/invoice`} variant="outline" size="xs">
                    {dict.reports.openInvoice}
                  </LinkButton>
                </TableCell>
              </TableRow>
            ))}
            {sales.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground">
                  {dict.contacts.noSalesYet}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{dict.contacts.paymentsReceived}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.common.date}</TableHead>
              <TableHead>{dict.common.reference}</TableHead>
              <TableHead>{dict.contacts.intoAccount}</TableHead>
              <TableHead className="text-right">{dict.common.amount}</TableHead>
              <TableHead className="text-right">{dict.common.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.date.toLocaleDateString("id-ID")}</TableCell>
                <TableCell>{p.reference || "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {p.account.code} — {p.account.name}
                </TableCell>
                <TableCell className="text-right">{formatIDR(p.amount)}</TableCell>
                <TableCell className="text-right">
                  <LinkButton href={`/payments/${p.id}/kwitansi`} variant="outline" size="xs">
                    {dict.reports.openKwitansi}
                  </LinkButton>
                </TableCell>
              </TableRow>
            ))}
            {payments.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  {dict.contacts.noPaymentsYet}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
