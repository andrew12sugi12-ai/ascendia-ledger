"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { approveOrderAction, rejectOrderAction } from "@/server/actions/orders.actions";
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

export function ApprovalActions({ saleId }: { saleId: string }) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.approvals;
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  async function onApprove() {
    setBusy(true);
    try {
      const res = await approveOrderAction(saleId);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(t.approved);
      router.refresh();
    } catch {
      toast.error(dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  async function onReject() {
    setBusy(true);
    try {
      const res = await rejectOrderAction(saleId, reason || undefined);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(t.rejected);
      setRejectOpen(false);
      setReason("");
      router.refresh();
    } catch {
      toast.error(dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center justify-end gap-2">
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>
          {t.reject}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.confirmReject}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t.rejectReason}</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <Button variant="destructive" onClick={onReject} disabled={busy} className="w-full">
              {busy ? dict.common.saving : t.confirmReject}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <Button size="sm" onClick={onApprove} disabled={busy}>
        {t.approve}
      </Button>
    </div>
  );
}
