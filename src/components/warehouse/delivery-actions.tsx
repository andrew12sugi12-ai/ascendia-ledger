"use client";

import { useId, useState } from "react";
import { Check, Printer, Truck } from "lucide-react";
import { toast } from "sonner";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { useI18n } from "@/components/i18n-provider";
import { Button, buttonVariants } from "@/components/ui/button";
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
import {
  cancelSuratJalanAction,
  createSuratJalanAction,
  markDeliveredAction,
} from "@/server/actions/warehouse.actions";

const printPage = (id: string) => `/warehouse/deliveries/${id}/print`;

/** What the warehouse can do with a surat jalan that exists. */
export function SuratJalanActions({
  note,
  customer,
}: {
  note: { id: string; number: string; delivered: boolean };
  customer: string;
}) {
  const t = useI18n().dict.warehouse;
  const { run, busy } = useAction();
  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      <ConfirmButton
        label={t.cancelSj}
        title={fill(t.cancelSjTitle, { number: note.number })}
        description={customer}
        body={t.cancelSjBody}
        done={t.cancelSjDone}
        action={() => cancelSuratJalanAction(note.id)}
      />
      <a
        href={printPage(note.id)}
        target="_blank"
        rel="noreferrer"
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <Printer />
        {t.print}
      </a>
      {!note.delivered && (
        <Button
          size="sm"
          disabled={busy}
          onClick={() =>
            run(
              () => markDeliveredAction(note.id),
              () => toast.success(fill(t.markedDelivered, { number: note.number }))
            )
          }
        >
          <Check />
          {t.markDelivered}
        </Button>
      )}
    </div>
  );
}

export function CreateSuratJalan({ saleId, customer }: { saleId: string; customer: string }) {
  const { dict } = useI18n();
  const t = dict.warehouse;
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ driver: "", vehicle: "", notes: "" });
  const id = useId();
  const fields = [
    ["driver", t.driver],
    ["vehicle", t.plateNo],
    ["notes", t.notes],
  ] as const;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Truck />
        {t.createSuratJalan}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {t.createSuratJalan}: {customer}
          </DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => createSuratJalanAction(saleId, values),
              (note) => {
                toast.success(fill(t.madeSj, { number: note.number }));
                setOpen(false);
                window.open(printPage(note.id), "_blank");
              }
            );
          }}
        >
          {fields.map(([key, label]) => (
            <div key={key} className="space-y-2">
              <Label htmlFor={`${id}-${key}`}>
                {label}{" "}
                <span className="font-normal text-muted-foreground">({dict.common.optional})</span>
              </Label>
              <Input
                id={`${id}-${key}`}
                autoComplete="off"
                value={values[key]}
                onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
              />
            </div>
          ))}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? dict.common.saving : t.create}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
