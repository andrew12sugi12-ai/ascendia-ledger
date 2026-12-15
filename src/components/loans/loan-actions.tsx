"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import {
  recordLoanPrepaymentAction,
  recordLoanPayoffAction,
  recordLoanRateChangeAction,
  recordLoanWriteOffAction,
} from "@/server/actions/loans.actions";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
const wide = "w-auto min-w-(--anchor-width) max-w-[22rem]";
const label = (a: Acct) => `${a.code} · ${a.name}`;
const items = (arr: Acct[]) => Object.fromEntries(arr.map((a) => [a.id, label(a)]));

export function LoanActions({
  loanId,
  outstanding,
  isBullet,
  cashBankAccounts,
  writeOffAccounts,
}: {
  loanId: string;
  outstanding: number;
  isBullet: boolean;
  cashBankAccounts: Acct[];
  writeOffAccounts: Acct[];
}) {
  const { dict } = useI18n();
  const t = dict.loans;
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  // Prepay
  const [pOpen, setPOpen] = useState(false);
  const [pDate, setPDate] = useState(today);
  const [pAmount, setPAmount] = useState<number | undefined>(undefined);
  const [pCash, setPCash] = useState(cashBankAccounts[0]?.id ?? "");
  const [pSaving, setPSaving] = useState(false);

  async function prepay() {
    setPSaving(true);
    try {
      await recordLoanPrepaymentAction({ loanId, date: new Date(pDate), amount: pAmount ?? 0, paymentAccountId: pCash });
      toast.success(t.prepaid);
      setPOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setPSaving(false);
    }
  }

  // Payoff
  const [oOpen, setOOpen] = useState(false);
  const [oDate, setODate] = useState(today);
  const [oSettlement, setOSettlement] = useState<number | undefined>(outstanding);
  const [oCash, setOCash] = useState(cashBankAccounts[0]?.id ?? "");
  const [oSaving, setOSaving] = useState(false);
  const extraInterest = Math.round(((oSettlement ?? outstanding) - outstanding) * 100) / 100;

  async function payoff() {
    setOSaving(true);
    try {
      await recordLoanPayoffAction({
        loanId,
        date: new Date(oDate),
        paymentAccountId: oCash,
        settlementAmount: oSettlement ?? outstanding,
      });
      toast.success(t.paidOff);
      setOOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setOSaving(false);
    }
  }

  // Rate change
  const [cOpen, setCOpen] = useState(false);
  const [cDate, setCDate] = useState(today);
  const [cRate, setCRate] = useState("");
  const [cSaving, setCSaving] = useState(false);

  async function changeRate() {
    setCSaving(true);
    try {
      await recordLoanRateChangeAction({ loanId, date: new Date(cDate), newAnnualRate: (parseFloat(cRate) || 0) / 100 });
      toast.success(t.rateChanged);
      setCOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setCSaving(false);
    }
  }

  // Write off
  const [wOpen, setWOpen] = useState(false);
  const [wDate, setWDate] = useState(today);
  const [wAccount, setWAccount] = useState(writeOffAccounts[0]?.id ?? "");
  const [wNote, setWNote] = useState("");
  const [wSaving, setWSaving] = useState(false);

  async function writeOff() {
    setWSaving(true);
    try {
      await recordLoanWriteOffAction({ loanId, date: new Date(wDate), creditAccountId: wAccount, note: wNote.trim() || undefined });
      toast.success(t.writtenOff);
      setWOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setWSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {/* Prepay */}
      {!isBullet && (
        <Dialog open={pOpen} onOpenChange={setPOpen}>
          <DialogTrigger render={<Button size="sm" variant="outline" />}>{t.prepay}</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.prepay}</DialogTitle>
              <DialogDescription>{t.prepayHint}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
                {t.outstanding}: <span className="font-semibold tabular-nums">{formatIDR(outstanding)}</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{t.prepayAmount}</Label>
                  <CurrencyInput value={pAmount} onValueChange={setPAmount} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t.paymentDate}</Label>
                  <Input type="date" value={pDate} onChange={(e) => setPDate(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>{t.paymentAccount}</Label>
                <Select items={items(cashBankAccounts)} value={pCash} onValueChange={(v) => setPCash(v ?? "")}>
                  <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent alignItemWithTrigger={false} className={wide}>
                    {cashBankAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{label(a)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">{t.prepayNote}</p>
            </div>
            <DialogFooter>
              <Button onClick={prepay} disabled={pSaving || !pAmount || !pCash}>{pSaving ? dict.common.saving : t.prepay}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Rate change */}
      {!isBullet && (
        <Dialog open={cOpen} onOpenChange={setCOpen}>
          <DialogTrigger render={<Button size="sm" variant="outline" />}>{t.changeRate}</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.changeRate}</DialogTitle>
              <DialogDescription>{t.changeRateHint}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>{t.newRate}</Label>
                  <div className="relative">
                    <Input type="number" step="0.01" value={cRate} onChange={(e) => setCRate(e.target.value)} className="pr-7 text-right tabular-nums" />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>{t.effectiveDate}</Label>
                  <Input type="date" value={cDate} onChange={(e) => setCDate(e.target.value)} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{t.changeRateNote}</p>
            </div>
            <DialogFooter>
              <Button onClick={changeRate} disabled={cSaving || !cRate}>{cSaving ? dict.common.saving : t.changeRate}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Payoff */}
      <Dialog open={oOpen} onOpenChange={setOOpen}>
        <DialogTrigger render={<Button size="sm" variant="outline" />}>{t.payoff}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.payoff}</DialogTitle>
            <DialogDescription>{t.payoffHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {t.outstanding}: <span className="font-semibold tabular-nums">{formatIDR(outstanding)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.settlementAmount}</Label>
                <CurrencyInput value={oSettlement} onValueChange={setOSettlement} />
              </div>
              <div className="space-y-1.5">
                <Label>{t.paymentDate}</Label>
                <Input type="date" value={oDate} onChange={(e) => setODate(e.target.value)} />
              </div>
            </div>
            {extraInterest > 0 && (
              <div className="rounded-md border px-3 py-2 text-sm text-muted-foreground">
                {t.payoffInterest}: <span className="font-semibold tabular-nums">{formatIDR(extraInterest)}</span>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>{t.paymentAccount}</Label>
              <Select items={items(cashBankAccounts)} value={oCash} onValueChange={(v) => setOCash(v ?? "")}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className={wide}>
                  {cashBankAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{label(a)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={payoff} disabled={oSaving || !oCash}>{oSaving ? dict.common.saving : t.confirmPayoff}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Write off */}
      <Dialog open={wOpen} onOpenChange={setWOpen}>
        <DialogTrigger render={<Button size="sm" variant="destructive" />}>{t.writeOff}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.writeOff}</DialogTitle>
            <DialogDescription>{t.writeOffHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {t.outstanding}: <span className="font-semibold tabular-nums">{formatIDR(outstanding)}</span>
            </div>
            <div className="space-y-1.5">
              <Label>{t.writeOffAccount}</Label>
              <Select items={items(writeOffAccounts)} value={wAccount} onValueChange={(v) => setWAccount(v ?? "")}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className={wide}>
                  {writeOffAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{label(a)}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t.writeOffNote}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.effectiveDate}</Label>
                <Input type="date" value={wDate} onChange={(e) => setWDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t.notes}</Label>
              <Textarea value={wNote} onChange={(e) => setWNote(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="destructive" onClick={writeOff} disabled={wSaving || !wAccount}>{wSaving ? dict.common.saving : t.confirmWriteOff}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
