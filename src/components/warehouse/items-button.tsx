"use client";

import { List } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export type ViewItem = {
  sku: string;
  name: string;
  qty: number;
  actual?: number | null;
};

function fmtQty(n: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
}

// A compact "N items" button that opens a scrollable list — orders/purchases can
// carry 10+ SKUs, too many to show inline in the table.
export function ItemsButton({
  items,
  title,
  buttonLabel,
  qtyLabel,
  actualLabel,
}: {
  items: ViewItem[];
  title: string;
  buttonLabel: string; // e.g. "12 items"
  qtyLabel: string;
  actualLabel?: string;
}) {
  const showActual = items.some((i) => i.actual != null);
  return (
    <Dialog>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <List className="mr-1 h-4 w-4" />
        {buttonLabel}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] space-y-1 overflow-y-auto">
          <div
            className="grid items-center gap-3 border-b px-1 pb-1 text-xs font-medium text-muted-foreground"
            style={{ gridTemplateColumns: showActual ? "1fr auto auto" : "1fr auto" }}
          >
            <span>SKU</span>
            <span className="w-16 text-right">{qtyLabel}</span>
            {showActual && <span className="w-20 text-right">{actualLabel}</span>}
          </div>
          {items.map((it, i) => {
            const mismatch = it.actual != null && it.actual !== it.qty;
            return (
              <div
                key={`${it.sku}-${i}`}
                className="grid items-center gap-3 px-1 py-1"
                style={{ gridTemplateColumns: showActual ? "1fr auto auto" : "1fr auto" }}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{it.name}</p>
                  <p className="font-mono text-[11px] text-muted-foreground">{it.sku}</p>
                </div>
                <span className="w-16 text-right text-sm tabular-nums">{fmtQty(it.qty)}</span>
                {showActual && (
                  <span
                    className={`w-20 text-right text-sm tabular-nums ${mismatch ? "text-destructive" : ""}`}
                  >
                    {it.actual == null ? "—" : fmtQty(it.actual)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
