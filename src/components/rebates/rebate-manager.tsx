"use client";

import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { useI18n } from "@/components/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { OptionSelect } from "@/components/ui/option-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAction } from "@/components/use-action";
import { formatIDR, formatNumber } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import {
  applyRebateAction,
  createRebateAction,
  deleteRebateAction,
  forfeitRebateAction,
  previewRebateBasisAction,
  undoRebateAction,
} from "@/server/actions/rebates.actions";

export type RebateRow = {
  id: string;
  year: number;
  quarter: number;
  basisAmount: number;
  ratePct: number | null;
  amount: number;
  status: "PENDING" | "RELEASABLE" | "APPLIED" | "FORFEITED";
  appliedAt: Date | null;
};

const QUARTERS = (["1", "2", "3", "4"] as const).map((id) => ({ id, label: `Q${id}` }));

/** The volume rebates of one customer, on their page. */
export function RebateManager({
  customerId,
  rebates,
  year,
  quarter,
}: {
  customerId: string;
  rebates: RebateRow[];
  /** The quarter to start with. */
  year: number;
  quarter: number;
}) {
  const t = useI18n().dict.rebates;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">{t.title}</h2>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.howItWorks}</p>
      </div>
      <NewRebate customerId={customerId} year={year} quarter={quarter} />
      {rebates.length > 0 ? (
        <RebateList rebates={rebates} />
      ) : (
        <p className="text-sm text-muted-foreground">{t.empty}</p>
      )}
    </section>
  );
}

type Basis = { basisAmount: number; quarterPaid: boolean };

function NewRebate(props: { customerId: string; year: number; quarter: number }) {
  const { customerId } = props;
  const { dict } = useI18n();
  const t = dict.rebates;
  const { run, busy } = useAction();
  const [year, setYear] = useState<number | undefined>(props.year);
  const [quarter, setQuarter] = useState(props.quarter);
  const [rate, setRate] = useState<number>();
  const [amount, setAmount] = useState<number>();
  const [found, setFound] = useState<{ period: string; basis: Basis } | null>(null);
  const id = useId();

  const period = `${year}-${quarter}`;
  const basis = found?.period === period ? found.basis : null;
  const suggested = basis && rate ? Math.round((basis.basisAmount * rate) / 100) : 0;

  useEffect(() => {
    if (!year || year < 2000 || year > 2100) return;
    let current = true;
    previewRebateBasisAction(customerId, year, quarter).then((res) => {
      if (current && res.ok) setFound({ period: `${year}-${quarter}`, basis: res.data });
    });
    return () => {
      current = false;
    };
  }, [customerId, year, quarter]);

  return (
    <form
      noValidate
      className="space-y-3 rounded-lg border bg-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!year || !amount) return void toast.error(t.needAmount);
        run(
          () => createRebateAction({ customerId, year, quarter, amount, ratePct: rate ?? null }),
          () => {
            toast.success(t.saved);
            setAmount(undefined);
            setRate(undefined);
          }
        );
      }}
    >
      <div className="grid items-end gap-4 sm:grid-cols-[6rem_6rem_7rem_minmax(0,1fr)_auto]">
        <div className="space-y-2">
          <Label htmlFor={`${id}-year`}>{t.year}</Label>
          <NumberInput id={`${id}-year`} value={year} onValueChange={setYear} />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-quarter`}>{t.quarter}</Label>
          <OptionSelect
            id={`${id}-quarter`}
            className="mb-0!"
            options={QUARTERS}
            value={String(quarter)}
            onValueChange={(q) => setQuarter(Number(q))}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-rate`}>{t.rate}</Label>
          <NumberInput
            id={`${id}-rate`}
            placeholder="—"
            value={rate}
            onValueChange={setRate}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-amount`}>{t.amount}</Label>
          <CurrencyInput id={`${id}-amount`} value={amount} onValueChange={setAmount} />
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? dict.common.saving : t.newRebate}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        {basis ? (
          <>
            <span>
              {t.basis}:{" "}
              <span className="font-medium text-foreground tabular-nums">
                {formatIDR(basis.basisAmount)}
              </span>
            </span>
            <span className={basis.quarterPaid ? "text-success" : "text-warning"}>
              {basis.quarterPaid ? t.quarterPaidYes : t.quarterPaidNo}
            </span>
            {suggested > 0 && suggested !== amount && (
              <Button type="button" variant="outline" size="xs" onClick={() => setAmount(suggested)}>
                {fill(t.useSuggested, { amount: formatIDR(suggested) })}
              </Button>
            )}
          </>
        ) : (
          dict.common.loading
        )}
      </div>
    </form>
  );
}

function RebateList({ rebates }: { rebates: RebateRow[] }) {
  const { dict } = useI18n();
  const t = dict.rebates;
  const { run, busy } = useAction();
  const statuses = {
    PENDING: { label: t.statusPending, variant: "secondary" },
    RELEASABLE: { label: t.statusReleasable, variant: "default" },
    APPLIED: { label: t.statusApplied, variant: "outline" },
    FORFEITED: { label: t.statusForfeited, variant: "destructive" },
  } as const;

  return (
    <Table cards>
      <TableHeader>
        <TableRow>
          <TableHead>{t.period}</TableHead>
          <TableHead className="text-right">{t.amount}</TableHead>
          <TableHead>{t.status}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rebates.map((r) => {
          const name = `${r.year} Q${r.quarter}`;
          const what = `${name}: ${formatIDR(r.amount)}`;
          const status = statuses[r.status];
          const open = r.status === "PENDING" || r.status === "RELEASABLE";
          return (
            <TableRow key={r.id}>
              <TableCell className="font-medium">{name}</TableCell>
              <TableCell className="text-right tabular-nums">
                <span className="font-medium">{formatIDR(r.amount)}</span>
                <span className="block text-xs text-muted-foreground">
                  {r.ratePct !== null && `${formatNumber(r.ratePct)}% × `}
                  {formatIDR(r.basisAmount)}
                </span>
              </TableCell>
              <TableCell className="whitespace-normal">
                <Badge variant={status.variant}>
                  {r.appliedAt
                    ? fill(t.appliedOn, { date: r.appliedAt.toLocaleDateString("id-ID") })
                    : status.label}
                </Badge>
              </TableCell>
              <TableCell className="max-sm:col-span-2">
                <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                  {r.status === "RELEASABLE" && (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => applyRebateAction(r.id),
                          () => toast.success(t.applied)
                        )
                      }
                    >
                      {t.apply}
                    </Button>
                  )}
                  {open && (
                    <ConfirmButton
                      label={t.forfeit}
                      title={t.forfeit}
                      description={what}
                      body={t.confirmForfeit}
                      done={t.forfeited}
                      action={() => forfeitRebateAction(r.id)}
                    />
                  )}
                  {r.status === "APPLIED" ? (
                    <ConfirmButton
                      label={t.undo}
                      title={t.undoTitle}
                      description={what}
                      body={t.undoBody}
                      done={t.undone}
                      action={() => undoRebateAction(r.id)}
                    />
                  ) : (
                    <ConfirmDeleteButton
                      size="sm"
                      description={what}
                      body={t.confirmDelete}
                      action={() => deleteRebateAction(r.id)}
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
