"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PackageCheck, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import {
  markReceivedAction,
  markReturnReceivedAction,
} from "@/server/actions/warehouse.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Line = { id: string; sku: string; name: string; ordered: number };

export function ConfirmReceipt({
  id,
  kind = "purchase",
  lines,
  labels,
}: {
  id: string;
  kind?: "purchase" | "return";
  lines: Line[];
  labels: {
    confirm: string;
    help: string;
    item: string;
    ordered: string;
    counted: string;
    note: string;
    notePlaceholder: string;
    submit: string;
    discrepancyWarn: string;
  };
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);
  // Actual counted qty per line, as strings for the inputs; default = ordered.
  const [counts, setCounts] = useState<Record<string, string>>(
    () => Object.fromEntries(lines.map((l) => [l.id, String(l.ordered)]))
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const hasDiscrepancy = lines.some(
    (l) => Number(counts[l.id] ?? l.ordered) !== l.ordered
  );

  async function onConfirm() {
    setBusy(true);
    try {
      const payload = lines.map((l) => ({
        lineId: l.id,
        receivedQty: Number(counts[l.id] ?? l.ordered) || 0,
      }));
      if (kind === "return") {
        await markReturnReceivedAction(id, payload, note);
      } else {
        await markReceivedAction(id, payload, note);
      }
      toast.success(labels.submit);
      setOpen(false);
      setNote("");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <PackageCheck className="mr-1 h-4 w-4" />
        {labels.confirm}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.confirm}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">{labels.help}</p>

          <div className="space-y-2">
            <div className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-1 text-xs font-medium text-muted-foreground">
              <span>{labels.item}</span>
              <span className="w-16 text-right">{labels.ordered}</span>
              <span className="w-24 text-right">{labels.counted}</span>
            </div>
            {lines.map((l) => {
              const mismatch = Number(counts[l.id] ?? l.ordered) !== l.ordered;
              return (
                <div key={l.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{l.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{l.sku}</p>
                  </div>
                  <span className="w-16 text-right text-sm tabular-nums">{l.ordered}</span>
                  <Input
                    inputMode="decimal"
                    value={counts[l.id] ?? ""}
                    onChange={(e) =>
                      setCounts((c) => ({ ...c, [l.id]: e.target.value }))
                    }
                    className={`w-24 text-right ${mismatch ? "border-destructive text-destructive" : ""}`}
                  />
                </div>
              );
            })}
          </div>

          {hasDiscrepancy && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{labels.discrepancyWarn}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={hasDiscrepancy ? labels.notePlaceholder : labels.note}
              autoComplete="off"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button
              type="button"
              variant={hasDiscrepancy ? "destructive" : "default"}
              disabled={busy}
              onClick={onConfirm}
            >
              {busy ? dict.common.saving : labels.submit}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
