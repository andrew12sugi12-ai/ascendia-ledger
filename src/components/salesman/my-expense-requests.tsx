"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { uploadExpenseProofAction } from "@/server/actions/expense-requests.actions";
import { formatIDR } from "@/lib/currency";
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

type Row = {
  id: string;
  date: string; // preformatted
  description: string;
  amount: number;
  approvedAmount: number | null;
  category: string;
  status: string;
  rejectReason: string | null;
  hasProof: boolean;
};

const STATUS_VARIANT: Record<string, "secondary" | "default" | "destructive" | "outline"> = {
  PENDING: "secondary",
  APPROVED: "default",
  REJECTED: "destructive",
  NEEDS_PROOF: "outline",
};

function ReuploadProof({ id, label, uploading }: { id: string; label: string; uploading: string }) {
  const router = useRouter();
  const { dict } = useI18n();
  const [busy, setBusy] = useState(false);

  async function onPick(file: File | null) {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("id", id);
    fd.set("file", file);
    const res = await uploadExpenseProofAction(fd);
    setBusy(false);
    if (res.ok) {
      toast.success(dict.expenseReq.proofSent);
      router.refresh();
    } else toast.error(res.message);
  }

  return (
    <label
      className={buttonVariants({
        variant: "outline",
        size: "sm",
        className: busy ? "cursor-wait opacity-50" : "cursor-pointer",
      })}
    >
      <input
        type="file"
        accept="image/png,image/jpeg,image/webp,application/pdf"
        className="hidden"
        disabled={busy}
        onChange={(e) => onPick(e.target.files?.[0] ?? null)}
      />
      {busy ? uploading : label}
    </label>
  );
}

export function MyExpenseRequests({ rows }: { rows: Row[] }) {
  const { dict } = useI18n();
  const t = dict.expenseReq;

  const statusLabel = (s: string) =>
    s === "PENDING"
      ? t.statusPending
      : s === "APPROVED"
      ? t.statusApproved
      : s === "REJECTED"
      ? t.statusRejected
      : s === "NEEDS_PROOF"
      ? t.statusNeedsProof
      : s;

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        {t.noRequests}
      </p>
    );
  }

  const totalRequested = rows.reduce((s, r) => s + r.amount, 0);
  const totalApproved = rows.reduce(
    (s, r) => s + (r.status === "APPROVED" ? r.approvedAmount ?? r.amount : 0),
    0
  );

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{dict.common.description}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead>{t.proof}</TableHead>
            <TableHead>{dict.common.status}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="whitespace-nowrap">{r.date}</TableCell>
              <TableCell>
                <div>{r.description}</div>
                {r.status === "APPROVED" && r.approvedAmount != null && r.approvedAmount < r.amount && (
                  <div className="text-xs text-muted-foreground">
                    {t.approvedPartial}: {formatIDR(r.approvedAmount)}
                  </div>
                )}
                {(r.status === "NEEDS_PROOF" || r.status === "REJECTED") && r.rejectReason && (
                  <div className="text-xs text-amber-600 dark:text-amber-400">“{r.rejectReason}”</div>
                )}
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
                    {t.viewProof}
                  </a>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Badge variant={STATUS_VARIANT[r.status] ?? "secondary"}>{statusLabel(r.status)}</Badge>
                  {r.status === "NEEDS_PROOF" && (
                    <ReuploadProof id={r.id} label={t.addProof} uploading={dict.common.saving} />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={2}>{t.totalRequested}</TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatIDR(totalRequested)}
            </TableCell>
            <TableCell colSpan={2} />
          </TableRow>
          <TableRow>
            <TableCell colSpan={2}>{t.totalApproved}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">
              {formatIDR(totalApproved)}
            </TableCell>
            <TableCell colSpan={2} />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}
