"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { recordDepreciationAction } from "@/server/actions/fixed-assets.actions";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function RecordDepreciationButton({
  entryId,
  sequence,
  amount,
  periodDate,
}: {
  entryId: string;
  sequence: number;
  amount: number;
  periodDate: string; // ISO yyyy-mm-dd
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(periodDate);
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      await recordDepreciationAction({ entryId, date: new Date(date) });
      toast.success(t.depreciationPosted);
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline" className="h-8" />}>{t.recordDepreciation}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.recordDepreciation} #{sequence}</DialogTitle>
          <DialogDescription>{t.depreciationHint}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            {t.amount}: <span className="font-semibold tabular-nums">{formatIDR(amount)}</span>
          </div>
          <div className="space-y-1.5">
            <Label>{t.postDate}</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving}>
            {saving ? dict.common.saving : t.confirmDepreciation}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
