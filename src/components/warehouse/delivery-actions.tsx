"use client";

import { useId, useState } from "react";
import { Check, ImageIcon, Printer, Truck } from "lucide-react";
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
import { NumberInput } from "@/components/ui/number-input";
import { UploadButton } from "@/components/ui/upload-button";
import { useAction } from "@/components/use-action";
import { fill } from "@/lib/i18n/fill";
import {
  cancelSuratJalanAction,
  createSuratJalanAction,
  markDeliveredAction,
  uploadDeliveryProofAction,
} from "@/server/actions/warehouse.actions";

const printPage = (id: string) => `/warehouse/deliveries/${id}/print`;

/** The photo of the signed surat jalan: add it, look at it, or replace it. */
export function DeliveryProof({ note }: { note: { id: string; hasProof: boolean } }) {
  const t = useI18n().dict.warehouse;
  return (
    <>
      {note.hasProof && (
        <a
          href={`/api/attachments/deliveries/${note.id}`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ImageIcon />
          {t.viewProof}
        </a>
      )}
      <UploadButton
        size="sm"
        label={note.hasProof ? t.changeProof : t.addProof}
        hint={t.proofHint}
        record={["id", note.id]}
        action={uploadDeliveryProofAction}
        onDone={() => toast.success(t.proofSaved)}
      />
    </>
  );
}

/** What the warehouse can do with a surat jalan that exists. */
export function SuratJalanActions({
  note,
  customer,
}: {
  note: { id: string; number: string; delivered: boolean; hasProof: boolean };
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
      <DeliveryProof note={note} />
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

type Left = { productId: string; sku: string; name: string; left: number };

export function CreateSuratJalan({
  saleId,
  customer,
  goods,
  rest,
}: {
  saleId: string;
  customer: string;
  /** What is not on a surat jalan yet. */
  goods: Left[];
  /** Part of the order already went out. */
  rest: boolean;
}) {
  const t = useI18n().dict.warehouse;
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <Truck />
        {rest ? t.sendRest : t.createSuratJalan}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {t.createSuratJalan}: {customer}
          </DialogTitle>
        </DialogHeader>
        {/* Made anew each time it opens, so it starts with what is left now. */}
        {open && <SuratJalanForm saleId={saleId} goods={goods} onClose={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SuratJalanForm({
  saleId,
  goods,
  onClose,
}: {
  saleId: string;
  goods: Left[];
  onClose: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.warehouse;
  const { run, busy } = useAction();
  const [values, setValues] = useState({ driver: "", vehicle: "", notes: "" });
  const [going, setGoing] = useState<(number | undefined)[]>(() => goods.map((g) => g.left));
  const id = useId();
  const fields = [
    ["driver", t.driver],
    ["vehicle", t.plateNo],
    ["notes", t.notes],
  ] as const;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const lines = goods.map((g, i) => ({ productId: g.productId, quantity: going[i] ?? 0 }));
        run(
          () => createSuratJalanAction(saleId, { ...values, lines }),
          (note) => {
            toast.success(fill(t.madeSj, { number: note.number }));
            onClose();
            window.open(printPage(note.id), "_blank");
          }
        );
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-1 font-medium">{t.goodsOnTrip}</legend>
        <p className="text-muted-foreground">{t.goodsOnTripHelp}</p>
        <ul className="max-h-64 divide-y overflow-y-auto rounded-md border px-3">
          {goods.map((g, i) => (
            <li key={g.productId} className="flex items-center justify-between gap-3 py-2">
              <label htmlFor={`${id}-${i}`} className="min-w-0 wrap-anywhere">
                {g.name}
                <span className="block font-mono text-xs text-muted-foreground">{g.sku}</span>
              </label>
              <div className="flex shrink-0 items-center gap-2">
                <NumberInput
                  id={`${id}-${i}`}
                  className="w-20"
                  aria-invalid={(going[i] ?? 0) > g.left}
                  value={going[i]}
                  onValueChange={(n) => setGoing((now) => now.with(i, n))}
                />
                <span className="w-16 text-xs text-muted-foreground tabular-nums">
                  {fill(t.ofLeft, { n: g.left.toLocaleString("id-ID") })}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </fieldset>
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
        <Button type="button" variant="outline" onClick={onClose}>
          {dict.common.cancel}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? dict.common.saving : t.create}
        </Button>
      </div>
    </form>
  );
}
