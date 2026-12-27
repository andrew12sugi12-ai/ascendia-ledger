"use client";

import { useState } from "react";
import { AlertTriangle, PackageCheck } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { useAction } from "@/components/use-action";
import { cn } from "@/lib/utils";
import {
  markReceivedAction,
  markReturnReceivedAction,
  receiveOrderAction,
} from "@/server/actions/warehouse.actions";

export type CheckInLine = { id: string; sku: string; name: string; qty: number };

/** Count what arrived, line by line, and check it in. */
export function ConfirmReceipt({
  id,
  kind,
  lines,
}: {
  id: string;
  /** For an order, a line is a product, and `qty` is what is still to come. */
  kind: "purchase" | "return" | "order";
  lines: CheckInLine[];
}) {
  const { dict } = useI18n();
  const t = dict.warehouse;
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  // Everything arrived unless someone says otherwise.
  const [counts, setCounts] = useState<Record<string, number | undefined>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, l.qty]))
  );
  const [note, setNote] = useState("");

  const isOrder = kind === "order";
  const title = isOrder ? t.toWarehouse : kind === "return" ? t.confirmReturn : t.confirmReceipt;
  const help = isOrder
    ? t.toWarehouseHelp
    : kind === "return"
      ? t.returnsReceivingHelp
      : t.checkArrival;
  const differs = lines.some((l) => counts[l.id] !== l.qty);
  // Part of an order can come later, so fewer is nothing to report. More is.
  const report = isOrder ? lines.some((l) => (counts[l.id] ?? 0) > l.qty) : differs;
  const complete =
    lines.every((l) => counts[l.id] !== undefined) &&
    (!isOrder || lines.some((l) => counts[l.id]));

  const onConfirm = () =>
    run(
      () => {
        if (isOrder) {
          const goods = lines.map((l) => ({
            productId: l.id,
            left: l.qty,
            quantity: counts[l.id] ?? 0,
          }));
          return receiveOrderAction(id, goods, note);
        }
        const save = kind === "return" ? markReturnReceivedAction : markReceivedAction;
        const counted = lines.map((l) => ({ lineId: l.id, receivedQty: counts[l.id] ?? 0 }));
        return save(id, counted, note);
      },
      () => {
        toast.success(isOrder ? t.toWarehouseDone : t.markedReceived);
        setOpen(false);
      }
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={isOrder ? "default" : "outline"} size="sm" />}>
        <PackageCheck />
        {title}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {help}
        </p>

        <div className="max-h-[50vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b [&_th]:py-1.5 [&_th]:font-medium">
                <th>{t.item}</th>
                <th className="w-16 text-right">{isOrder ? t.toCome : kind === "return" ? t.qty : t.ordered}</th>
                <th className="w-28 text-right">{t.counted}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id} className="border-b last:border-0 [&_td]:py-1.5">
                  <td>
                    {l.name}
                    <span className="block font-mono text-xs text-muted-foreground">{l.sku}</span>
                  </td>
                  <td className="text-right tabular-nums">{l.qty.toLocaleString("id-ID")}</td>
                  <td className="pl-3">
                    <NumberInput
                      aria-label={`${t.counted}: ${l.name}`}
                      value={counts[l.id]}
                      onValueChange={(n) => setCounts((c) => ({ ...c, [l.id]: n }))}
                      className={cn(
                        (isOrder ? (counts[l.id] ?? 0) > l.qty : counts[l.id] !== l.qty) &&
                          "border-destructive text-destructive"
                      )}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {isOrder && differs && !report && (
          <p className="rounded-md bg-muted p-2 text-sm">{t.restLater}</p>
        )}
        {report && (
          <p className="flex items-start gap-2 rounded-md bg-destructive/5 p-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {isOrder ? t.moreThanOrdered : t.discrepancyWarn}
          </p>
        )}
        <Input
          aria-label={t.receiptNote}
          placeholder={report ? t.reportNotePlaceholder : t.receiptNote}
          autoComplete="off"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {dict.common.cancel}
          </Button>
          <Button disabled={busy || !complete} onClick={onConfirm}>
            {busy ? dict.common.saving : t.markReceived}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
