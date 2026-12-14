"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { recordLoanPaymentAction } from "@/server/actions/loans.actions";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Acct = { id: string; code: string; name: string };

export function RecordPaymentButton({
  installmentId,
  sequence,
  totalDue,
  cashBankAccounts,
}: {
  installmentId: string;
  sequence: number;
  totalDue: number;
  cashBankAccounts: Acct[];
}) {
  const { dict } = useI18n();
  const t = dict.loans;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentAccountId, setPaymentAccountId] = useState(cashBankAccounts[0]?.id ?? "");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      await recordLoanPaymentAction({
        installmentId,
        date: new Date(date),
        paymentAccountId,
      });
      toast.success(t.paymentPosted);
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
      <DialogTrigger render={<Button size="sm" variant="outline" className="h-8" />}>
        {t.recordPayment}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.recordPayment} #{sequence}</DialogTitle>
          <DialogDescription>{t.paymentHint}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
            {t.colTotalDue}: <span className="font-semibold tabular-nums">{formatIDR(totalDue)}</span>
          </div>
          <div className="space-y-1.5">
            <Label>{t.paymentDate}</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.paymentAccount}</Label>
            <Select
              items={Object.fromEntries(cashBankAccounts.map((a) => [a.id, `${a.code} · ${a.name}`]))}
              value={paymentAccountId}
              onValueChange={(v) => setPaymentAccountId(v ?? "")}
            >
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="w-auto min-w-(--anchor-width) max-w-[22rem]">
                {cashBankAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving || !paymentAccountId}>
            {saving ? dict.common.saving : t.confirmPayment}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
