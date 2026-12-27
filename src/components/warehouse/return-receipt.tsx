"use client";

import { useState } from "react";
import { PackageCheck } from "lucide-react";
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
import type { CheckInLine } from "@/components/warehouse/confirm-receipt";
import { receiveReturnAction } from "@/server/actions/warehouse.actions";

type Counted = { good?: number; damaged?: number };

/** Count what a toko sent back, and say what of it can still be sold. */
export function ReturnReceipt({ id, lines }: { id: string; lines: CheckInLine[] }) {
  const { dict } = useI18n();
  const t = dict.warehouse;
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  // Everything came back in good order unless someone says otherwise.
  const [counts, setCounts] = useState<Record<string, Counted>>(() =>
    Object.fromEntries(lines.map((l) => [l.id, { good: l.qty, damaged: 0 }]))
  );
  const [note, setNote] = useState("");

  const total = ({ good = 0, damaged = 0 }: Counted) => good + damaged;
  const differs = lines.some((l) => total(counts[l.id]) !== l.qty);
  const ready =
    Object.values(counts).every((c) => c.good !== undefined && c.damaged !== undefined) &&
    Object.values(counts).some((c) => total(c) > 0);

  const onConfirm = () =>
    run(
      () =>
        receiveReturnAction(
          id,
          lines.map((l) => ({
            lineId: l.id,
            good: counts[l.id].good ?? 0,
            damaged: counts[l.id].damaged ?? 0,
          })),
          note
        ),
      () => {
        toast.success(t.returnDone);
        setOpen(false);
      }
    );

  const field = (line: CheckInLine, key: keyof Counted, label: string) => (
    <NumberInput
      aria-label={`${label}: ${line.name}`}
      value={counts[line.id][key]}
      onValueChange={(n) =>
        setCounts((c) => ({ ...c, [line.id]: { ...c[line.id], [key]: n } }))
      }
    />
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <PackageCheck />
        {t.toWarehouse}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.returnArrived}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{t.returnArrivedHelp}</p>

        <ul className="max-h-[50vh] divide-y overflow-y-auto text-sm">
          {lines.map((l) => (
            <li key={l.id} className="space-y-2 py-3 first:pt-0">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0">
                  {l.name}
                  <span className="block font-mono text-xs text-muted-foreground">{l.sku}</span>
                </p>
                <p className="shrink-0 text-muted-foreground">
                  {t.announced}: {l.qty.toLocaleString("id-ID")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 pr-1">
                <label className="space-y-1">
                  <span className="text-xs font-medium">{t.good}</span>
                  {field(l, "good", t.good)}
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium">{t.damaged}</span>
                  {field(l, "damaged", t.damaged)}
                </label>
              </div>
            </li>
          ))}
        </ul>

        {differs && <p className="rounded-md bg-muted p-2 text-sm">{t.returnDiffers}</p>}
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
          <Button disabled={busy || !ready} onClick={onConfirm}>
            {busy ? dict.common.saving : t.markReceived}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
