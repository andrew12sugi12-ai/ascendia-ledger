import { listPayments } from "@/server/services/payments.service";
import { auth } from "@/auth";
import { deletePaymentAction } from "@/server/actions/payments.actions";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { GiroPaymentActions } from "@/components/payments/giro-payment-actions";
import { AttachmentCell } from "@/components/payments/attachment-cell";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function PaymentsPage() {
  const dict = await getDict();
  const session = await auth();
  const role = session?.user.role;
  // The accountant (bookkeeper) and admin can remove a wrong payment and re-enter it.
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";
  const payments = await listPayments();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.payments.title}</h1>
        <LinkButton href="/payments/new">{dict.payments.newPayment}</LinkButton>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{dict.common.type}</TableHead>
            <TableHead>{dict.payments.party}</TableHead>
            <TableHead>{dict.payments.method}</TableHead>
            <TableHead>{dict.common.account}</TableHead>
            <TableHead>{dict.payments.proof}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead className="text-right">{dict.common.actions}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payments.map((p) => (
            <TableRow key={p.id}>
              <TableCell>{p.date.toLocaleDateString("id-ID")}</TableCell>
              <TableCell>
                <Badge variant={p.type === "CUSTOMER_RECEIPT" ? "default" : "secondary"}>
                  {p.type === "CUSTOMER_RECEIPT" ? dict.payments.received : dict.payments.paidOut}
                </Badge>
              </TableCell>
              <TableCell>{p.customer?.name ?? p.supplier?.name ?? "—"}</TableCell>
              <TableCell>
                <span className="text-sm">{dict.payments.methodLabels[p.method] ?? p.method}</span>
                {p.giroStatus && (
                  <Badge
                    variant={p.giroStatus === "CLEARED" ? "default" : p.giroStatus === "BOUNCED" ? "destructive" : "secondary"}
                    className="ml-2"
                  >
                    {dict.payments.giroStatusLabels[p.giroStatus] ?? p.giroStatus}
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {p.account.code} — {p.account.name}
              </TableCell>
              <TableCell>
                <AttachmentCell paymentId={p.id} hasAttachment={!!p.attachmentPath} />
              </TableCell>
              <TableCell className="text-right">{formatIDR(p.amount)}</TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-2">
                  {p.type === "CUSTOMER_RECEIPT" && (
                    <LinkButton
                      href={`/payments/${p.id}/kwitansi`}
                      variant="outline"
                      size="xs"
                    >
                      {dict.reports.openKwitansi}
                    </LinkButton>
                  )}
                  {p.giroStatus === "PENDING" && <GiroPaymentActions paymentId={p.id} />}
                  {canManage && (
                    <ConfirmDeleteButton
                      action={deletePaymentAction.bind(null, p.id)}
                      description={`${dict.payments.title}: ${p.customer?.name ?? p.supplier?.name ?? ""} — ${formatIDR(p.amount)}`}
                      size="xs"
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {payments.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="text-center text-muted-foreground">
                {dict.payments.noPayments}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
