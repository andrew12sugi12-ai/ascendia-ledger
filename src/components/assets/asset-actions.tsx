"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import {
  disposeAssetAction,
  improveAssetAction,
  revalueAssetAction,
} from "@/server/actions/fixed-assets.actions";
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

export function AssetActions({
  assetId,
  bookValue,
  cashBankAccounts,
  fundingAccounts,
}: {
  assetId: string;
  bookValue: number;
  cashBankAccounts: Acct[];
  fundingAccounts: Acct[];
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  // Dispose
  const [dOpen, setDOpen] = useState(false);
  const [dDate, setDDate] = useState(today);
  const [destroyed, setDestroyed] = useState(false);
  const [proceeds, setProceeds] = useState<number | undefined>(undefined);
  const [dCash, setDCash] = useState(cashBankAccounts[0]?.id ?? "");
  const [dNote, setDNote] = useState("");
  const [dSaving, setDSaving] = useState(false);
  const proc = destroyed ? 0 : proceeds ?? 0;
  const gainLoss = Math.round((proc - bookValue) * 100) / 100;

  async function dispose() {
    setDSaving(true);
    try {
      const res = await disposeAssetAction({
        assetId,
        date: new Date(dDate),
        proceeds: proc,
        cashAccountId: proc > 0 ? dCash : undefined,
        note: dNote.trim() || undefined,
      });
      toast.success(res.gainLoss >= 0 ? t.disposedGain.replace("{v}", formatIDR(res.gainLoss)) : t.disposedLoss.replace("{v}", formatIDR(-res.gainLoss)));
      setDOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setDSaving(false);
    }
  }

  // Improve
  const [iOpen, setIOpen] = useState(false);
  const [iDate, setIDate] = useState(today);
  const [iAmount, setIAmount] = useState<number | undefined>(undefined);
  const [iFunding, setIFunding] = useState("");
  const [iMonths, setIMonths] = useState("0");
  const [iNote, setINote] = useState("");
  const [iSaving, setISaving] = useState(false);

  async function improve() {
    setISaving(true);
    try {
      await improveAssetAction({
        assetId,
        date: new Date(iDate),
        amount: iAmount ?? 0,
        fundingAccountId: iFunding,
        extraMonths: parseInt(iMonths, 10) || 0,
        note: iNote.trim() || undefined,
      });
      toast.success(t.improved);
      setIOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setISaving(false);
    }
  }

  // Revalue / impair
  const [rOpen, setROpen] = useState(false);
  const [rDate, setRDate] = useState(today);
  const [rValue, setRValue] = useState<number | undefined>(bookValue);
  const [rNote, setRNote] = useState("");
  const [rSaving, setRSaving] = useState(false);
  const rDelta = Math.round(((rValue ?? bookValue) - bookValue) * 100) / 100;

  async function revalue() {
    setRSaving(true);
    try {
      await revalueAssetAction({
        assetId,
        date: new Date(rDate),
        newBookValue: rValue ?? 0,
        note: rNote.trim() || undefined,
      });
      toast.success(rDelta >= 0 ? t.revaluedUp : t.revaluedDown);
      setROpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setRSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {/* Add value */}
      <Dialog open={iOpen} onOpenChange={setIOpen}>
        <DialogTrigger render={<Button size="sm" variant="outline" />}>{t.addValue}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.addValue}</DialogTitle>
            <DialogDescription>{t.addValueHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.eventAmount}</Label>
                <CurrencyInput value={iAmount} onValueChange={setIAmount} />
              </div>
              <div className="space-y-1.5">
                <Label>{t.eventDate}</Label>
                <Input type="date" value={iDate} onChange={(e) => setIDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t.fundingAccount}</Label>
              <Select items={items(fundingAccounts)} value={iFunding} onValueChange={(v) => setIFunding(v ?? "")}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className={wide}>
                  {fundingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{label(a)}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{t.extraMonths}</Label>
              <Input type="number" min="0" value={iMonths} onChange={(e) => setIMonths(e.target.value)} className="text-right tabular-nums" />
              <p className="text-xs text-muted-foreground">{t.extraMonthsHint}</p>
            </div>
            <div className="space-y-1.5">
              <Label>{t.notes}</Label>
              <Textarea value={iNote} onChange={(e) => setINote(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={improve} disabled={iSaving || !iAmount || !iFunding}>{iSaving ? dict.common.saving : t.addValue}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Revalue / impair */}
      <Dialog open={rOpen} onOpenChange={setROpen}>
        <DialogTrigger render={<Button size="sm" variant="outline" />}>{t.revalue}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.revalue}</DialogTitle>
            <DialogDescription>{t.revalueHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {t.bookValue}: <span className="font-semibold tabular-nums">{formatIDR(bookValue)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t.newBookValue}</Label>
                <CurrencyInput value={rValue} onValueChange={setRValue} />
              </div>
              <div className="space-y-1.5">
                <Label>{t.eventDate}</Label>
                <Input type="date" value={rDate} onChange={(e) => setRDate(e.target.value)} />
              </div>
            </div>
            {rDelta !== 0 && (
              <div className={`rounded-md border px-3 py-2 text-sm ${rDelta > 0 ? "text-emerald-600" : "text-red-600"}`}>
                {rDelta > 0 ? t.revalueSurplus : t.revalueImpairment}: <span className="font-semibold tabular-nums">{formatIDR(Math.abs(rDelta))}</span>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>{t.notes}</Label>
              <Textarea value={rNote} onChange={(e) => setRNote(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button onClick={revalue} disabled={rSaving || rDelta === 0}>{rSaving ? dict.common.saving : t.revalue}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dispose */}
      <Dialog open={dOpen} onOpenChange={setDOpen}>
        <DialogTrigger render={<Button size="sm" variant="destructive" />}>{t.dispose}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.dispose}</DialogTitle>
            <DialogDescription>{t.disposeHint}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {t.bookValue}: <span className="font-semibold tabular-nums">{formatIDR(bookValue)}</span>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={destroyed} onChange={(e) => setDestroyed(e.target.checked)} className="size-4 accent-primary" />
              {t.destroyed}
            </label>
            {!destroyed && (
              <>
                <div className="space-y-1.5">
                  <Label>{t.proceeds}</Label>
                  <CurrencyInput value={proceeds} onValueChange={setProceeds} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t.proceedsAccount}</Label>
                  <Select items={items(cashBankAccounts)} value={dCash} onValueChange={(v) => setDCash(v ?? "")}>
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false} className={wide}>
                      {cashBankAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{label(a)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            <div className={`rounded-md border px-3 py-2 text-sm ${gainLoss >= 0 ? "text-emerald-600" : "text-red-600"}`}>
              {gainLoss >= 0 ? t.disposalGain : t.disposalLoss}: <span className="font-semibold tabular-nums">{formatIDR(Math.abs(gainLoss))}</span>
            </div>
            <div className="space-y-1.5">
              <Label>{t.eventDate}</Label>
              <Input type="date" value={dDate} onChange={(e) => setDDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>{t.notes}</Label>
              <Textarea value={dNote} onChange={(e) => setDNote(e.target.value)} rows={2} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="destructive" onClick={dispose} disabled={dSaving || (!destroyed && proc > 0 && !dCash)}>
              {dSaving ? dict.common.saving : t.confirmDispose}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
