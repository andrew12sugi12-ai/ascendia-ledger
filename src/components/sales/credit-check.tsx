"use client";

import { AlertTriangle } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { CREDIT_REASON_TEXT, type CreditReason, type CreditSnapshot } from "@/lib/credit";
import { formatIDR } from "@/lib/currency";
import { cn } from "@/lib/utils";

/** What a toko already owes and may still owe, next to a sale on credit. */
export function CreditCheck({
  credit,
  charge,
  problems,
  accepted,
  onAccept,
}: {
  credit: CreditSnapshot;
  /** What this sale adds to the debt, PPN included. */
  charge: number;
  problems: CreditReason[];
  /** Whether the user chose to go ahead in spite of the problems. */
  accepted: boolean;
  onAccept: (accepted: boolean) => void;
}) {
  const { dict } = useI18n();
  const t = dict.credit;
  const limited = credit.creditLimit > 0;
  const left = credit.creditLimit - credit.receivable - credit.pendingOrders - charge;
  const rows: [string, string][] = [
    credit.receivable < 0
      ? [t.advance, formatIDR(-credit.receivable)]
      : [t.currentReceivable, formatIDR(credit.receivable)],
    ...(credit.pendingOrders > 0
      ? [[t.pendingOrders, formatIDR(credit.pendingOrders)] as [string, string]]
      : []),
    [t.creditLimit, limited ? formatIDR(credit.creditLimit) : t.noLimit],
    ...(limited ? [[t.availableAfterSale, formatIDR(left)] as [string, string]] : []),
  ];

  return (
    <div
      className={cn(
        "space-y-3 rounded-md border p-4 text-sm",
        problems.length > 0 ? "border-warning/50 bg-warning/10" : "bg-muted/30"
      )}
    >
      <dl className="grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {problems.length > 0 && (
        <div className="flex items-start gap-2 border-t border-warning/40 pt-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
          <div className="space-y-2">
            <p className="font-medium">{t.warningTitle}</p>
            <ul className="list-inside list-disc">
              {problems.map((p) => (
                <li key={p}>{t[CREDIT_REASON_TEXT[p]]}</li>
              ))}
            </ul>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={accepted}
                onChange={(e) => onAccept(e.target.checked)}
              />
              {t.confirmOverride}
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
