"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Truck, Printer, Check } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import {
  createSuratJalanAction,
  markDeliveredAction,
} from "@/server/actions/warehouse.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Labels = {
  create: string;
  driver: string;
  vehicle: string;
  notes: string;
  submit: string;
  print: string;
  markDelivered: string;
  title: string;
};

export function DeliveryActions({
  saleId,
  draftNote,
  labels,
}: {
  saleId: string;
  draftNote: { id: string; number: string } | null;
  labels: Labels;
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);
  const [driver, setDriver] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function onCreate() {
    setBusy(true);
    try {
      const res = await createSuratJalanAction(saleId, { driver, vehicle, notes });
      toast.success(`${labels.title} ${res.number}`);
      setOpen(false);
      setDriver("");
      setVehicle("");
      setNotes("");
      router.refresh();
      window.open(`/warehouse/deliveries/${res.id}/print`, "_blank");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  async function onDeliver(id: string) {
    setBusy(true);
    try {
      await markDeliveredAction(id);
      toast.success(labels.markDelivered);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  if (draftNote) {
    return (
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          nativeButton={false}
          render={<a href={`/warehouse/deliveries/${draftNote.id}/print`} target="_blank" rel="noreferrer" />}
        >
          <Printer className="mr-1 h-4 w-4" />
          {labels.print}
        </Button>
        <Button type="button" size="sm" disabled={busy} onClick={() => onDeliver(draftNote.id)}>
          <Check className="mr-1 h-4 w-4" />
          {labels.markDelivered}
        </Button>
      </div>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button type="button" variant="outline" size="sm" />}>
        <Truck className="mr-1 h-4 w-4" />
        {labels.create}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{labels.create}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{labels.driver}</Label>
            <Input value={driver} onChange={(e) => setDriver(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label>{labels.vehicle}</Label>
            <Input value={vehicle} onChange={(e) => setVehicle(e.target.value)} autoComplete="off" />
          </div>
          <div className="space-y-1.5">
            <Label>{labels.notes}</Label>
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} autoComplete="off" />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {dict.common.cancel}
            </Button>
            <Button type="button" disabled={busy} onClick={onCreate}>
              {busy ? dict.common.saving : labels.submit}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
