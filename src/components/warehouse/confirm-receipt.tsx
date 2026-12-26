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
import { markReceivedAction, markReturnReceivedAction } from "@/server/actions/warehouse.actions";

export type CheckInLine = { id: string; sku: string; name: string; qty: number };

/** Count what arrived, line by line, and check it in. */
export function ConfirmReceipt({
  id,
  kind,
  lines,
}: {
  id: string;
  kind: "purchase" | "return";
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

  const title = kind === "return" ? t.confirmReturn : t.confirmReceipt;
  const differs = lines.some((l) => counts[l.id] !== l.qty);
  const complete = lines.every((l) => counts[l.id] !== undefined);

  const onConfirm = () =>
    run(
      () => {
        const save = kind === "return" ? markReturnReceivedAction : markReceivedAction;
        const counted = lines.map((l) => ({ lineId: l.id, receivedQty: counts[l.id] ?? 0 }));
        return save(id, counted, note);
      },
      () => {
        toast.success(t.markedReceived);
        setOpen(false);
      }
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <PackageCheck />
        {title}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {kind === "return" ? t.returnsReceivingHelp : t.checkArrival}
        </p>

        <div className="max-h-[50vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b [&_th]:py-1.5 [&_th]:font-medium">
                <th>{t.item}</th>
                <th className="w-16 text-right">{kind === "return" ? t.qty : t.ordered}</th>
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
                      className={cn(counts[l.id] !== l.qty && "border-destructive text-destructive")}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {differs && (
          <p className="flex items-start gap-2 rounded-md bg-destructive/5 p-2 text-sm text-destructive">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {t.discrepancyWarn}
          </p>
        )}
        <Input
          aria-label={t.receiptNote}
          placeholder={differs ? t.reportNotePlaceholder : t.receiptNote}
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
