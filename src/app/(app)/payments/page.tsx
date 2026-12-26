import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { AttachmentCell } from "@/components/payments/attachment-cell";
import { GiroPaymentActions } from "@/components/payments/giro-payment-actions";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { ListFilters } from "@/components/ui/list-filters";
import { Pager } from "@/components/ui/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { readListFilter, type SearchParams } from "@/lib/list-params";
import { deletePaymentAction } from "@/server/actions/payments.actions";
import { listPayments } from "@/server/services/payments.service";

const GIRO_BADGE = { CLEARED: "outline", BOUNCED: "destructive", PENDING: "secondary" } as const;

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const t = dict.payments;
  const filter = readListFilter(params);
  const { rows, total } = await listPayments(filter);
  const filtered = !!(filter.q || filter.status || filter.from || filter.to);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <LinkButton href="/payments/new">{t.newPayment}</LinkButton>
      </div>
      <ListFilters
        placeholder={t.searchHint}
        statuses={[
          { id: "received", label: t.receiveFromCustomer },
          { id: "paid", label: t.paySupplier },
          { id: "giro", label: t.pendingGiros },
        ]}
      />

      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{t.party}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead className="text-right">{dict.common.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const date = p.date.toLocaleDateString("id-ID");
            const party = p.customer?.name ?? p.supplier?.name ?? "—";
            const received = p.type === "CUSTOMER_RECEIPT";
            const details = [
              t.methodLabels[p.method],
              p.instrumentNumber,
              p.giroStatus === "PENDING" &&
                p.dueDate &&
                fill(t.giroDue, { date: p.dueDate.toLocaleDateString("id-ID") }),
              `${p.account.code} — ${p.account.name}`,
              p.reference,
            ];
            return (
              <TableRow key={p.id}>
                <TableCell className="max-sm:hidden">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-medium">{party}</span>
                    <Badge
                      variant={received ? "outline" : "secondary"}
                      className={received ? "border-success/40 text-success" : undefined}
                    >
                      {received ? t.received : t.paidOut}
                    </Badge>
                    {p.giroStatus && (
                      <Badge variant={GIRO_BADGE[p.giroStatus]}>
                        {t.giroStatusLabels[p.giroStatus]}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <span className="sm:hidden">{date} · </span>
                    {details.filter(Boolean).join(" · ")}
                  </p>
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:self-start">
                  {formatIDR(p.amount)}
                </TableCell>
                <TableCell className="max-sm:col-span-2">
                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <AttachmentCell paymentId={p.id} hasAttachment={!!p.attachmentPath} />
                    {received && (
                      <LinkButton href={`/payments/${p.id}/kwitansi`} variant="outline" size="xs">
                        {dict.reports.openKwitansi}
                      </LinkButton>
                    )}
                    {p.giroStatus === "PENDING" && (
                      <GiroPaymentActions
                        paymentId={p.id}
                        about={[party, p.instrumentNumber].filter(Boolean).join(" · ")}
                        amount={Number(p.amount)}
                      />
                    )}
                    <ConfirmDeleteButton
                      action={deletePaymentAction.bind(null, p.id)}
                      description={`${party} — ${formatIDR(p.amount)}, ${date}`}
                      size="xs"
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                {filtered ? dict.list.nothing : t.noPayments}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Pager page={filter.page} total={total} params={params} />
    </div>
  );
}
