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
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";

/** A button that asks for a few words first: why it was turned down, what is missing. */
export function ReasonDialog({
  button,
  title = button,
  label,
  placeholder,
  confirmLabel = title,
  done,
  destructive = false,
  action,
}: {
  button: string;
  title?: string;
  /** What the words are for. */
  label: string;
  placeholder?: string;
  confirmLabel?: string;
  /** The message once it is done. */
  done: string;
  destructive?: boolean;
  action: (reason: string) => Promise<ActionResult<unknown>>;
}) {
  const { dict } = useI18n();
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const id = useId();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>{button}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => action(reason),
              () => {
                toast.success(done);
                setOpen(false);
                setReason("");
              }
            );
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={id}>{label}</Label>
            <Input
              id={id}
              placeholder={placeholder}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            className="w-full"
          >
            {busy ? dict.common.saving : confirmLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
