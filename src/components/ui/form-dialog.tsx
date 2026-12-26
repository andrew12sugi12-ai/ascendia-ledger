"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  useForm,
  type DefaultValues,
  type FieldValues,
  type UseFormReturn,
} from "react-hook-form";
import { toast } from "sonner";
import type { ZodType } from "zod";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Form } from "@/components/ui/form";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import { formatIDR } from "@/lib/currency";
import { cn } from "@/lib/utils";

type FormProps<T extends FieldValues, D> = {
  schema: ZodType<T, T>;
  /** What the form starts with, each time it opens. */
  defaultValues: DefaultValues<NoInfer<T>>;
  action: (values: NoInfer<T>) => Promise<ActionResult<D>>;
  /** The message once it is saved. */
  done: string;
  /** Where to go next, when that isn't this page. */
  goTo?: (data: D) => string;
  confirmLabel?: string;
  destructive?: boolean;
  children: (form: UseFormReturn<NoInfer<T>>) => ReactNode;
};

type DialogProps = {
  button: string;
  title?: string;
  description?: string;
} & Pick<ComponentProps<typeof Button>, "variant" | "size" | "disabled">;

/** A button that opens a small form, and closes it once it is saved. */
export function FormDialog<T extends FieldValues, D = void>({
  button,
  title = button,
  description,
  confirmLabel = title,
  variant,
  size,
  disabled,
  ...form
}: FormProps<T, D> & DialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant={variant} size={size} disabled={disabled} />}>
        {button}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogForm {...form} confirmLabel={confirmLabel} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

// Its own component, because it only exists while the dialog is open: what was
// typed before a cancel is gone the next time.
function DialogForm<T extends FieldValues, D>({
  schema,
  defaultValues,
  action,
  done,
  goTo,
  confirmLabel,
  destructive,
  children,
  close,
}: FormProps<T, D> & { close: () => void }) {
  const { dict } = useI18n();
  const { run, go, busy } = useAction();
  const form = useForm<T>({ resolver: zodResolver(schema), defaultValues });

  return (
    <Form {...form}>
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit((values) =>
          run(
            () => action(values as T),
            (data) => {
              toast.success(done);
              if (goTo) go(goTo(data));
              else close();
            }
          )
        )}
      >
        {children(form)}
        <DialogFooter>
          <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy}>
            {busy ? dict.common.saving : confirmLabel}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

/** An amount to keep in mind while filling in the form. */
export function Figure({
  label,
  amount,
  tone,
}: {
  label: string;
  amount: number;
  tone?: "good" | "bad";
}) {
  return (
    <p
      className={cn(
        "rounded-md border bg-muted/40 px-3 py-2 text-sm",
        tone === "good" && "text-success",
        tone === "bad" && "text-destructive"
      )}
    >
      {label}: <span className="font-semibold tabular-nums">{formatIDR(amount)}</span>
    </p>
  );
}
