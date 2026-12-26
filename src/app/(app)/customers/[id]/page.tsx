import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import {
  DocumentHistory,
  PaymentHistory,
  ProductHistory,
} from "@/components/contacts/history";
import { KartuLedger } from "@/components/contacts/kartu-ledger";
import { RebateManager } from "@/components/rebates/rebate-manager";
import { UnpostedBadge } from "@/components/sales/unposted-badge";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { reportYearMonth } from "@/lib/report-dates";
import { deleteCustomerAction } from "@/server/actions/customers.actions";
import { isPosted } from "@/server/sale-status";
import { getCustomerDetail, getCustomerLedger } from "@/server/services/balances.service";
import { listCustomerRebates } from "@/server/services/rebate.service";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [session, dict, detail] = await Promise.all([auth(), getDict(), getCustomerDetail(id)]);
  if (!detail) notFound();
  const [ledger, rebates] = await Promise.all([getCustomerLedger(id), listCustomerRebates(id)]);
  const { customer, receivable, sales, payments, productSummary } = detail;
  const t = dict.contacts;
  const today = reportYearMonth();
  const limit = Number(customer.creditLimit);
  const terms = [
    customer.cashOnly
      ? t.cashOnly
      : customer.termDays > 0 && fill(t.termSummary, { n: customer.termDays }),
    !customer.cashOnly && limit > 0 && fill(t.limitSummary, { amount: formatIDR(limit) }),
  ].filter(Boolean);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="text-sm text-muted-foreground">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            {customer.name}
            {!customer.isActive && <Badge variant="secondary">{dict.common.inactive}</Badge>}
          </h1>
          <p className="wrap-anywhere">
            {[customer.contactName, customer.phone, customer.email].filter(Boolean).join(" · ") ||
              dict.common.noContactInfo}
          </p>
          <p>{[customer.city, customer.province].filter(Boolean).join(", ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton
            href={`/payments/new?type=CUSTOMER_RECEIPT&customerId=${customer.id}`}
            size="sm"
          >
            {dict.payments.recordPayment}
          </LinkButton>
          <LinkButton href={`/customers/${customer.id}/statement`} variant="outline" size="sm">
            {dict.reports.openStatement}
          </LinkButton>
          <LinkButton href={`/customers/${customer.id}/edit`} variant="outline" size="sm">
            {dict.common.edit}
          </LinkButton>
          {session?.user.role === "ADMIN" && (
            <ConfirmDeleteButton
              action={deleteCustomerAction.bind(null, customer.id)}
              description={customer.name}
              redirectTo="/customers"
            />
          )}
        </div>
      </div>

      <div>
        <p className="text-sm text-muted-foreground">
          {receivable < 0 ? t.customerAdvance : t.outstandingReceivable}
        </p>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatIDR(Math.abs(receivable))}
        </p>
        {terms.length > 0 && (
          <p className="text-sm text-muted-foreground">{terms.join(" · ")}</p>
        )}
      </div>

      <KartuLedger
        title={t.kartuPiutang}
        subtitle={`${dict.reports.companyName} · ${customer.name}`}
        entries={ledger.entries}
        balance={ledger.balance}
        exportHref={`/api/customers/${customer.id}/ledger/export`}
      />

      <DocumentHistory
        title={t.salesHistory}
        empty={t.noSalesYet}
        rows={sales.map((s) => ({
          ...s,
          href: `/sales/${s.id}`,
          account: `${s.paymentAccount.code} — ${s.paymentAccount.name}`,
          status: isPosted(s.status) ? undefined : <UnpostedBadge status={s.status} dict={dict} />,
          action: isPosted(s.status) && (
            <LinkButton href={`/sales/${s.id}/invoice`} variant="outline" size="xs">
              {dict.reports.openInvoice}
            </LinkButton>
          ),
        }))}
      />

      <PaymentHistory
        title={t.paymentsReceived}
        accountLabel={t.intoAccount}
        rows={payments.map((p) => ({
          ...p,
          status: p.giroStatus && p.giroStatus !== "CLEARED" && (
            <Badge variant={p.giroStatus === "BOUNCED" ? "destructive" : "secondary"}>
              {dict.payments.giroStatusLabels[p.giroStatus]}
            </Badge>
          ),
          action: (
            <LinkButton href={`/payments/${p.id}/kwitansi`} variant="outline" size="xs">
              {dict.reports.openKwitansi}
            </LinkButton>
          ),
        }))}
      />

      <ProductHistory title={t.productsPurchased} rows={productSummary} />

      <RebateManager
        customerId={customer.id}
        rebates={rebates.map((r) => ({
          id: r.id,
          year: r.year,
          quarter: r.quarter,
          basisAmount: Number(r.basisAmount),
          ratePct: r.ratePct === null ? null : Number(r.ratePct),
          amount: Number(r.amount),
          status: r.status,
          appliedAt: r.appliedAt,
        }))}
        year={today.year}
        quarter={Math.floor(today.month / 3) + 1}
      />
    </div>
  );
}
