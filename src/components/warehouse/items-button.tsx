"use client";

import { List } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { fill } from "@/lib/i18n/fill";
import { cn } from "@/lib/utils";

export type ViewItem = {
  sku: string;
  name: string;
  qty: number;
  /** What was counted when the goods were checked in. */
  arrived?: number | null;
  /** Of those, how many can't be sold anymore. */
  damaged?: number;
};

const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

/** "12 items": opens the list, which is often too long to show in a table row. */
export function ItemsButton({
  items,
  title,
  size = "xs",
}: {
  items: ViewItem[];
  title: string;
  size?: "xs" | "sm";
}) {
  const t = useI18n().dict.warehouse;
  const counted = items.some((i) => i.arrived != null);
  return (
    <Dialog>
      <DialogTrigger render={<Button variant="outline" size={size} />}>
        <List />
        {fill(t.itemsCount, { n: items.length })}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr className="border-b [&_th]:py-1.5 [&_th]:font-medium">
                <th>{t.item}</th>
                <th className="w-16 text-right">{t.qty}</th>
                {counted && <th className="w-16 text-right">{t.arrived}</th>}
              </tr>
            </thead>
            <tbody>
              {items.map((item, i) => (
                <tr key={i} className="border-b align-top last:border-0 [&_td]:py-1.5">
                  <td>
                    {item.name}
                    <span className="block font-mono text-xs text-muted-foreground">{item.sku}</span>
                    {!!item.damaged && (
                      <span className="block text-xs text-destructive">
                        {fill(t.nDamaged, { n: qty(item.damaged) })}
                      </span>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{qty(item.qty)}</td>
                  {counted && (
                    <td
                      className={cn(
                        "text-right tabular-nums",
                        item.arrived !== item.qty && "font-medium text-destructive"
                      )}
                    >
                      {item.arrived == null ? "—" : qty(item.arrived)}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
  );
}
