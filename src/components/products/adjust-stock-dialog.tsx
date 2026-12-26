"use client";

import { useId, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { useAction } from "@/components/use-action";
import { adjustStockAction } from "@/server/actions/products.actions";

type Product = { id: string; label: string; quantity: number };

/** Correct the stock of a product to what was counted on the shelf. */
export function AdjustStockDialog({ product }: { product: Product }) {
  const t = useI18n().dict.adjust;
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>{t.adjustStock}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t.adjustStock}: {product.label}
          </DialogTitle>
        </DialogHeader>
        <AdjustStockForm product={product} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

// Apart from the dialog, so that it starts from the current stock every time it opens.
function AdjustStockForm({ product, onDone }: { product: Product; onDone: () => void }) {
  const { dict } = useI18n();
  const t = dict.adjust;
  const { run, busy } = useAction();
  const [counted, setCounted] = useState<number | undefined>(product.quantity);
  const [reason, setReason] = useState("");
  const id = useId();
  const same = counted === product.quantity;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (counted === undefined) return;
        run(
          () => adjustStockAction({ productId: product.id, actualQuantity: counted, reason }),
          () => {
            toast.success(t.adjusted);
            onDone();
          }
        );
      }}
    >
      <p className="text-sm text-muted-foreground">
        {t.recordedQty}:{" "}
        <span className="font-medium text-foreground tabular-nums">
          {product.quantity.toLocaleString("id-ID")}
        </span>
      </p>
      <div className="space-y-2">
        <Label htmlFor={`${id}-qty`}>{t.actualQty}</Label>
        <NumberInput id={`${id}-qty`} value={counted} onValueChange={setCounted} />
        {same && <p className="text-xs text-muted-foreground">{t.sameQty}</p>}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-reason`}>{t.reason}</Label>
        <Input
          id={`${id}-reason`}
          placeholder={t.reasonPlaceholder}
          autoComplete="off"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t.help}</p>
      <Button
        type="submit"
        className="w-full"
        disabled={busy || same || counted === undefined || !reason.trim()}
      >
        {busy ? dict.common.saving : t.confirm}
      </Button>
    </form>
  );
}
