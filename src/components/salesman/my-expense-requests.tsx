"use client";

import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UploadButton } from "@/components/ui/upload-button";
import { formatIDR } from "@/lib/currency";
import { uploadExpenseProofAction } from "@/server/actions/expense-requests.actions";
import type { ExpenseRequestRow } from "@/server/services/expense-requests.service";

export function MyExpenseRequests({ rows }: { rows: ExpenseRequestRow[] }) {
  const { dict } = useI18n();
  const t = dict.expenseReq;
  const status = {
    PENDING: [t.statusPending, "secondary"],
    APPROVED: [t.statusApproved, "default"],
    REJECTED: [t.statusRejected, "destructive"],
    NEEDS_PROOF: [t.statusNeedsProof, "outline"],
  } as const;

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        {t.noRequests}
      </p>
    );
  }

  const approvedOf = (r: ExpenseRequestRow) =>
    r.status === "APPROVED" ? (r.approvedAmount ?? r.amount) : 0;
  const totals: [string, number][] = [
    [t.totalRequested, rows.reduce((sum, r) => sum + r.amount, 0)],
    [t.totalApproved, rows.reduce((sum, r) => sum + approvedOf(r), 0)],
  ];

  return (
    <Table cards>
      <TableHeader>
        <TableRow>
          <TableHead>{dict.common.date}</TableHead>
          <TableHead>{dict.common.description}</TableHead>
          <TableHead className="text-right">{dict.common.amount}</TableHead>
          <TableHead>{dict.common.status}</TableHead>
          <TableHead className="text-right">{t.proof}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => {
          const date = r.date.toLocaleDateString("id-ID");
          const [label, variant] = status[r.status];
          const open = r.status === "PENDING" || r.status === "NEEDS_PROOF";
          return (
            <TableRow key={r.id}>
              <TableCell className="max-sm:hidden">{date}</TableCell>
              <TableCell className="whitespace-normal">
                <p className="font-medium">{r.description}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="sm:hidden">{date} · </span>
                  {dict.expenses.categories[r.category]}
                </p>
                {r.status === "APPROVED" && approvedOf(r) < r.amount && (
                  <p className="text-xs">
                    {t.approvedPartial}: {formatIDR(approvedOf(r))}
                  </p>
                )}
                {r.rejectReason && <p className="text-xs text-warning">“{r.rejectReason}”</p>}
              </TableCell>
              <TableCell className="text-right tabular-nums max-sm:self-start">
                {formatIDR(r.amount)}
              </TableCell>
              <TableCell>
                <Badge variant={variant}>{label}</Badge>
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {r.hasProof && (
                    <a
                      href={`/api/attachments/expense-requests/${r.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonVariants({ variant: "outline", size: "xs" })}
                    >
                      {t.viewProof}
                    </a>
                  )}
                  {open && (r.status === "NEEDS_PROOF" || !r.hasProof) && (
                    <UploadButton
                      label={t.addProof}
                      onDone={() => toast.success(t.proofSent)}
                      record={["id", r.id]}
                      action={uploadExpenseProofAction}
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
      <TableFooter>
        {totals.map(([label, amount]) => (
          <TableRow key={label}>
            <TableCell colSpan={2}>{label}</TableCell>
            <TableCell className="text-right tabular-nums">{formatIDR(amount)}</TableCell>
            <TableCell colSpan={2} className="max-sm:hidden" />
          </TableRow>
        ))}
      </TableFooter>
    </Table>
  );
}
