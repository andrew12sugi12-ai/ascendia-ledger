"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { formatIDR } from "@/lib/currency";
import {
  createRebateAction,
  applyRebateAction,
  forfeitRebateAction,
  deleteRebateAction,
  refreshRebateStatusAction,
  previewRebateBasisAction,
} from "@/server/actions/rebates.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type RebateRow = {
  id: string;
  year: number;
  quarter: number;
  basisAmount: number;
  ratePct: number | null;
  amount: number;
  status: "PENDING" | "RELEASABLE" | "APPLIED" | "FORFEITED";
  note: string | null;
  appliedAt: string | null;
};

// Customer-scoped rebate manager, rendered inside a customer's detail page.
export function RebateManager({
  customerId,
  rebates,
  defaultYear,
  defaultQuarter,
}: {
  customerId: string;
  rebates: RebateRow[];
  defaultYear: number;
  defaultQuarter: number;
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.rebates;
  const [isPending, startTransition] = useTransition();

  const [year, setYear] = useState(String(defaultYear));
  const [quarter, setQuarter] = useState(String(defaultQuarter));
  const [amount, setAmount] = useState<number | undefined>(undefined);
  const [ratePct, setRatePct] = useState("");
  const [note, setNote] = useState("");
  const [basis, setBasis] = useState<
    { basisAmount: number; quarterPaid: boolean } | null
  >(null);

  function loadBasis(y: string, q: string) {
    startTransition(async () => {
      try {
        const res = await previewRebateBasisAction(customerId, Number(y), Number(q));
        setBasis({ basisAmount: res.basisAmount, quarterPaid: res.quarterPaid });
      } catch {
        setBasis(null);
      }
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!amount || amount <= 0) {
      toast.error(t.amount);
      return;
    }
    startTransition(async () => {
      const res = await createRebateAction({
        customerId,
        year: Number(year),
        quarter: Number(quarter),
        amount,
        ratePct: ratePct ? Number(ratePct) : null,
        note: note || null,
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(t.saved);
      setAmount(undefined);
      setRatePct("");
      setNote("");
      setBasis(null);
      router.refresh();
    });
  }

  function runAction(
    fn: () => Promise<{ ok: boolean; message?: string }>,
    success: string,
    confirmMsg?: string
  ) {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.message ?? dict.common.somethingWentWrong);
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  const statusBadge = (s: RebateRow["status"]) => {
    const map = {
      PENDING: { label: t.statusPending, variant: "secondary" as const },
      RELEASABLE: { label: t.statusReleasable, variant: "default" as const },
      APPLIED: { label: t.statusApplied, variant: "outline" as const },
      FORFEITED: { label: t.statusForfeited, variant: "destructive" as const },
    };
    const b = map[s];
    return <Badge variant={b.variant}>{b.label}</Badge>;
  };

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">{t.title}</h2>
        <p className="text-sm text-muted-foreground max-w-2xl">{t.howItWorks}</p>
      </div>

      {/* Record a rebate for this customer */}
      <form onSubmit={onSubmit} className="rounded-lg border bg-card p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label>{t.year}</Label>
            <Input
              type="number"
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                loadBasis(e.target.value, quarter);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t.quarter}</Label>
            <Select
              value={quarter}
              onValueChange={(v) => {
                const val = v ?? quarter;
                setQuarter(val);
                loadBasis(year, val);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["1", "2", "3", "4"].map((q) => (
                  <SelectItem key={q} value={q}>
                    {`Q${q}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.rate}</Label>
            <Input
              type="number"
              step="0.01"
              value={ratePct}
              onChange={(e) => setRatePct(e.target.value)}
              placeholder="—"
            />
          </div>
          <div className="space-y-1.5">
            <Label>{t.amount}</Label>
            <CurrencyInput value={amount} onValueChange={setAmount} />
          </div>
          <div className="space-y-1.5">
            <Label aria-hidden="true" className="invisible select-none">
              {t.newRebate}
            </Label>
            <Button type="submit" disabled={isPending} className="w-full">
              {t.newRebate}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => loadBasis(year, quarter)}
          >
            {t.refresh}
          </Button>
          {basis && (
            <span className="text-muted-foreground">
              {t.basis}:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {formatIDR(basis.basisAmount)}
              </span>
              {" · "}
              <span
                className={
                  basis.quarterPaid
                    ? "text-green-600 dark:text-green-400"
                    : "text-amber-600 dark:text-amber-400"
                }
              >
                {basis.quarterPaid ? t.quarterPaidYes : t.quarterPaidNo}
              </span>
            </span>
          )}
        </div>
      </form>

      {/* This customer's rebates */}
      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.period}</TableHead>
              <TableHead className="text-right">{t.basis}</TableHead>
              <TableHead className="text-right">{t.rate}</TableHead>
              <TableHead className="text-right">{t.amount}</TableHead>
              <TableHead>{t.status}</TableHead>
              <TableHead className="text-right">{t.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rebates.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                  {t.empty}
                </TableCell>
              </TableRow>
            )}
            {rebates.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="tabular-nums">{`${r.year} Q${r.quarter}`}</TableCell>
                <TableCell className="text-right tabular-nums">{formatIDR(r.basisAmount)}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {r.ratePct != null ? `${r.ratePct}%` : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">{formatIDR(r.amount)}</TableCell>
                <TableCell>
                  {statusBadge(r.status)}
                  {r.status === "APPLIED" && r.appliedAt && (
                    <div className="text-xs text-muted-foreground mt-1">
                      {t.appliedOn.replace("{date}", new Date(r.appliedAt).toLocaleDateString("id-ID"))}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    {r.status === "RELEASABLE" && (
                      <Button
                        size="sm"
                        disabled={isPending}
                        onClick={() => runAction(() => applyRebateAction(r.id), t.applied)}
                      >
                        {t.apply}
                      </Button>
                    )}
                    {r.status === "PENDING" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending}
                        onClick={() => runAction(() => refreshRebateStatusAction(r.id), t.refresh)}
                      >
                        {t.refresh}
                      </Button>
                    )}
                    {(r.status === "PENDING" || r.status === "RELEASABLE") && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={isPending}
                        onClick={() => runAction(() => forfeitRebateAction(r.id), t.statusForfeited, t.confirmForfeit)}
                      >
                        {t.forfeit}
                      </Button>
                    )}
                    {r.status !== "APPLIED" && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={isPending}
                        onClick={() => runAction(() => deleteRebateAction(r.id), t.delete, t.confirmDelete)}
                      >
                        {t.delete}
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
