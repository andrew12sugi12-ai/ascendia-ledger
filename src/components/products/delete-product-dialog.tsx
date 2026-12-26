"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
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
import { useAction } from "@/components/use-action";
import { fill } from "@/lib/i18n/fill";
import { deleteProductAction } from "@/server/actions/products.actions";

// Deliberately hard to trigger: lives in a "Danger zone" on the edit page, and
// the confirm button stays disabled until the exact SKU is typed back.
export function DeleteProductDialog({ productId, sku }: { productId: string; sku: string }) {
  const { dict } = useI18n();
  const t = dict.products;
  const { run, go, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const id = useId();

  const onDelete = () =>
    run(
      () => deleteProductAction(productId),
      () => {
        toast.success(t.productDeleted);
        go("/products");
      }
    );

  return (
    <div className="max-w-2xl space-y-3 rounded-md border border-destructive/40 p-4">
      <div>
        <p className="text-sm font-medium text-destructive">{t.dangerZone}</p>
        <p className="text-xs text-muted-foreground">{t.deleteProductHelp}</p>
      </div>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          setTyped("");
        }}
      >
        <DialogTrigger
          render={
            <Button variant="outline" className="border-destructive/50 text-destructive" />
          }
        >
          <Trash2 />
          {t.deleteProduct}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.deleteProduct}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t.deleteProductHelp}</p>
          <div className="space-y-2">
            <Label htmlFor={id}>{t.deleteConfirmPrompt}</Label>
            <Input
              id={id}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={fill(t.deleteConfirmPlaceholder, { sku })}
              autoComplete="off"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button
              variant="destructive"
              disabled={busy || typed.trim() !== sku}
              onClick={onDelete}
            >
              {busy ? dict.common.saving : t.deleteButton}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
