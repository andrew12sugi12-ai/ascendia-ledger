"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import {
  approveExpenseRequestAction,
  rejectExpenseRequestAction,
  requestMoreProofAction,
} from "@/server/actions/expense-requests.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Option = { id: string; label: string };

export function ExpenseRequestActions({
  id,
  requestedAmount,
  accounts,
}: {
  id: string;
  requestedAmount: number;
  accounts: Option[];
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.expenseReq;

  const [busy, setBusy] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);

  const [amount, setAmount] = useState(requestedAmount);
  const [accountId, setAccountId] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");

  const accountItems = Object.fromEntries(accounts.map((a) => [a.id, a.label]));

  async function onApprove() {
    if (!accountId) {
      toast.error(t.chooseAccount);
      return;
    }
    setBusy(true);
    const res = await approveExpenseRequestAction(id, accountId, amount);
    setBusy(false);
    if (res.ok) {
      toast.success(t.approved);
      setApproveOpen(false);
      router.refresh();
    } else toast.error(res.message);
  }

  async function onReject() {
    setBusy(true);
    const res = await rejectExpenseRequestAction(id, reason || undefined);
    setBusy(false);
    if (res.ok) {
      toast.success(t.rejected);
      setRejectOpen(false);
      setReason("");
      router.refresh();
    } else toast.error(res.message);
  }

  async function onMoreProof() {
    setBusy(true);
    const res = await requestMoreProofAction(id, note || undefined);
    setBusy(false);
    if (res.ok) {
      toast.success(t.moreProofSent);
      setProofOpen(false);
      setNote("");
      router.refresh();
    } else toast.error(res.message);
  }

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {/* Ask for more proof */}
      <Dialog open={proofOpen} onOpenChange={setProofOpen}>
        <DialogTrigger render={<Button variant="outline" size="sm" disabled={busy} />}>
          {t.askProof}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.askProof}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t.noteToSalesman}</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.notePlaceholder} />
            </div>
            <Button onClick={onMoreProof} disabled={busy} className="w-full">
              {busy ? dict.common.saving : t.sendBack}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reject */}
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

      {/* Approve (with optional partial amount) */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogTrigger render={<Button size="sm" disabled={busy} />}>{t.approve}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.approveTitle}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t.approvedAmount}</Label>
              <CurrencyInput value={amount} onValueChange={(v) => setAmount(v ?? 0)} />
              <p className="text-xs text-muted-foreground">{t.partialHint}</p>
            </div>
            <div className="space-y-2">
              <Label>{t.paidFrom}</Label>
              <Select items={accountItems} value={accountId} onValueChange={(v) => setAccountId(v ?? "")}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Kas/Bank" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button onClick={onApprove} disabled={busy} className="w-full">
              {busy ? dict.common.saving : t.confirmApprove}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
