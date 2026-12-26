"use client";

import { useState } from "react";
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
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";

/** A button for something that is hard to take back: it asks first. */
export function ConfirmButton({
  action,
  label,
  title,
  description,
  body,
  confirmLabel = label,
  done,
  redirectTo,
  variant = "outline",
  size = "sm",
}: {
  action: () => Promise<ActionResult<unknown>>;
  label: string;
  title: string;
  /** What it is about, for example the customer and the date. */
  description?: string;
  /** What will happen. */
  body: string;
  confirmLabel?: string;
  /** The message once it is done. */
  done: string;
  /** Where to go when the page itself will be gone. */
  redirectTo?: string;
  variant?: "outline" | "destructive";
  size?: "sm" | "xs";
}) {
  const { dict } = useI18n();
  const { run, go, busy } = useAction();
  const [open, setOpen] = useState(false);

  const onConfirm = () =>
    run(action, () => {
      toast.success(done);
      if (redirectTo) go(redirectTo);
      else setOpen(false);
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={variant} size={size} />}>{label}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {description && <p className="text-sm font-medium">{description}</p>}
        <p className="text-sm text-muted-foreground">{body}</p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            {dict.common.cancel}
          </Button>
          <Button
            variant={variant === "destructive" ? "destructive" : "default"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? dict.common.saving : confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
