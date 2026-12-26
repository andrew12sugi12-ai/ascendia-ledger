"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { businessToday } from "@/lib/report-dates";
import { returnAmounts } from "@/lib/sale-return";
import { recordSalesReturnAction } from "@/server/actions/sales-return.actions";

type Line = {
  saleLineId: string;
  sku: string;
  name: string;
  sold: number;
  alreadyReturned: number;
  unitPrice: number;
};
type Amounts = { gross: number; net: number; ppn: number };

export function SalesReturnForm({
  saleId,
  lines,
  basis,
  refundFrom,
}: {
  saleId: string;
  lines: Line[];
  /** What the sale charged, and what earlier returns gave back. */
  basis: { sale: Amounts; prior: Amounts };
  /** The account the money goes back out of; null when the customer simply owes less. */
  refundFrom: string | null;
}) {
  const { dict } = useI18n();
  const t = dict.returns;
  const { run, go, busy } = useAction();

  const [quantity, setQuantity] = useState<Record<string, number | undefined>>({});
  const [reason, setReason] = useState("");
  const [number, setNumber] = useState("");
  const [restock, setRestock] = useState(true);
  const [date, setDate] = useState<Date | undefined>(businessToday);

  const gross = lines.reduce((sum, l) => sum + (quantity[l.saleLineId] ?? 0) * l.unitPrice, 0);
  const { net, ppn } = returnAmounts(basis.sale, basis.prior, gross);

  function onSubmit() {
    const returned = lines.flatMap((l) => {
      const units = quantity[l.saleLineId] ?? 0;
      return units > 0 ? [{ saleLineId: l.saleLineId, quantity: units }] : [];
    });
    if (returned.length === 0) return toast.error(t.nothingToReturn);
    if (!date) return toast.error(t.pickDate);
    run(
      () => recordSalesReturnAction({ saleId, date, reason, number, restock, lines: returned }),
      ({ id }) => {
        toast.success(t.recorded);
        go(`/returns/${id}`);
      }
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid max-w-2xl gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="return-number">{t.number}</Label>
          <Input
            id="return-number"
            placeholder={dict.common.optional}
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="return-date">{dict.common.date}</Label>
          <DateInput id="return-date" value={date} onValueChange={setDate} />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="return-reason">{t.reason}</Label>
          <Input
            id="return-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t.reasonPlaceholder}
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={restock}
              onChange={(e) => setRestock(e.target.checked)}
            />
            {t.restock}
          </label>
          <p className="text-xs text-muted-foreground">{t.restockHelp}</p>
        </div>
      </div>

      <ul className="divide-y rounded-md border">
        {lines.map((l) => {
          const left = l.sold - l.alreadyReturned;
          return (
            <li
              key={l.saleLineId}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 text-sm">
                <p className="font-medium">{l.name}</p>
                <p className="text-muted-foreground">
                  <span className="font-mono text-xs">{l.sku}</span> · {formatIDR(l.unitPrice)}
                </p>
                <p className="text-muted-foreground">
                  {t.sold}: {l.sold}
                  {l.alreadyReturned > 0 && ` · ${t.alreadyReturned}: ${l.alreadyReturned}`}
                </p>
              </div>
              <label className="flex shrink-0 items-center gap-3 text-sm">
                {t.qtyToReturn}
                <NumberInput
                  className="w-24"
                  disabled={left <= 0}
                  value={quantity[l.saleLineId]}
                  onValueChange={(units) =>
                    setQuantity((now) => ({
                      ...now,
                      [l.saleLineId]: units && Math.min(left, Math.max(0, units)),
                    }))
                  }
                />
              </label>
            </li>
          );
        })}
      </ul>

      <div className="ml-auto w-full max-w-sm space-y-2">
        <dl className="space-y-1 rounded-md border p-4 text-sm tabular-nums">
          <Row label={t.goodsValue} value={formatIDR(gross)} />
          {basis.sale.net < basis.sale.gross && (
            <Row label={t.discountShare} value={`−${formatIDR(gross - net)}`} />
          )}
          {basis.sale.ppn > 0 && <Row label={dict.sales.ppnLine} value={formatIDR(ppn)} />}
          <div className="flex justify-between gap-4 border-t pt-1 text-base font-semibold">
            <dt>{t.returnValue}</dt>
            <dd>{formatIDR(net + ppn)}</dd>
          </div>
        </dl>
        <p className="text-xs text-muted-foreground">
          {refundFrom ? fill(t.refundFrom, { account: refundFrom }) : t.offDebt}
        </p>
      </div>

      <div className="flex gap-2">
        <Button onClick={onSubmit} disabled={busy}>
          {busy ? dict.common.saving : t.record}
        </Button>
        <Button type="button" variant="outline" onClick={() => go(`/sales/${saleId}`)}>
          {dict.common.cancel}
        </Button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
