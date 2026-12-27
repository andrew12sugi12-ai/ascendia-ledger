import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import {
  DocumentHistory,
  PaymentHistory,
  ProductHistory,
} from "@/components/contacts/history";
import { KartuLedger } from "@/components/contacts/kartu-ledger";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { deleteSupplierAction } from "@/server/actions/suppliers.actions";
import { getSupplierDetail, getSupplierLedger } from "@/server/services/balances.service";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [session, dict, detail] = await Promise.all([auth(), getDict(), getSupplierDetail(id)]);
  if (!detail) notFound();
  const ledger = await getSupplierLedger(id);
  const { supplier, payable, purchases, payments, productSummary } = detail;
  const t = dict.contacts;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="text-sm text-muted-foreground">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            {supplier.name}
            {!supplier.isActive && <Badge variant="secondary">{dict.common.inactive}</Badge>}
          </h1>
          <p className="wrap-anywhere">
            {[supplier.contactName, supplier.phone, supplier.email].filter(Boolean).join(" · ") ||
              dict.common.noContactInfo}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <LinkButton
            href={`/payments/new?type=SUPPLIER_PAYMENT&supplierId=${supplier.id}`}
            size="sm"
          >
            {dict.payments.recordPayment}
          </LinkButton>
          <LinkButton href={`/suppliers/${supplier.id}/edit`} variant="outline" size="sm">
            {dict.common.edit}
          </LinkButton>
          {session?.user.role === "ADMIN" && (
            <ConfirmDeleteButton
              action={deleteSupplierAction.bind(null, supplier.id)}
              description={supplier.name}
              redirectTo="/suppliers"
            />
          )}
        </div>
      </div>

      <div>
        <p className="text-sm text-muted-foreground">
          {payable < 0 ? t.supplierAdvance : t.outstandingPayable}
        </p>
        <p className="text-3xl font-semibold tracking-tight tabular-nums">
          {formatIDR(Math.abs(payable))}
        </p>
        {supplier.held > 0 && (
          <p className="text-sm text-muted-foreground">
            {fill(dict.po.heldForSupplier, { amount: formatIDR(supplier.held) })}
          </p>
        )}
      </div>

      <KartuLedger
        title={t.kartuHutang}
        subtitle={`${dict.reports.companyName} · ${supplier.name}`}
        entries={ledger.entries}
        balance={ledger.balance}
      />

      <DocumentHistory
        title={t.purchaseHistory}
        empty={t.noPurchasesYet}
        rows={purchases.map((p) => ({
          ...p,
          href: `/purchases/${p.id}`,
          account: `${p.paymentAccount.code} — ${p.paymentAccount.name}`,
          total: Number(p.totalAmount),
        }))}
      />

      <PaymentHistory title={t.paymentsMade} accountLabel={t.fromAccount} rows={payments} />

      <ProductHistory title={t.productsSupplied} rows={productSummary} />
    </div>
  );
}
