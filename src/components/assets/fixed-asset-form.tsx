"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createFixedAssetAction } from "@/server/actions/fixed-assets.actions";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Acct = { id: string; code: string; name: string };
const wide = "w-auto min-w-(--anchor-width) max-w-[22rem]";

export function FixedAssetForm({
  assetAccounts,
  accumulatedAccounts,
  expenseAccounts,
  fundingAccounts,
  defaultAssetAccountId,
  defaultAccumulatedAccountId,
  defaultExpenseAccountId,
}: {
  assetAccounts: Acct[];
  accumulatedAccounts: Acct[];
  expenseAccounts: Acct[];
  fundingAccounts: Acct[];
  defaultAssetAccountId?: string;
  defaultAccumulatedAccountId?: string;
  defaultExpenseAccountId?: string;
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  const router = useRouter();
  const today = new Date().toISOString().slice(0, 10);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [reference, setReference] = useState("");
  const [acquisitionDate, setAcquisitionDate] = useState(today);
  const [acquisitionCost, setAcquisitionCost] = useState<number | undefined>(undefined);
  const [salvageValue, setSalvageValue] = useState<number | undefined>(undefined);
  const [usefulLifeMonths, setUsefulLifeMonths] = useState("60");
  const [method, setMethod] = useState("STRAIGHT_LINE");
  const [assetAccountId, setAssetAccountId] = useState(defaultAssetAccountId ?? "");
  const [accumulatedAccountId, setAccumulatedAccountId] = useState(defaultAccumulatedAccountId ?? "");
  const [expenseAccountId, setExpenseAccountId] = useState(defaultExpenseAccountId ?? "");
  const [postAcquisition, setPostAcquisition] = useState(true);
  const [fundingAccountId, setFundingAccountId] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const acctLabel = (a: Acct) => `${a.code} · ${a.name}`;
  const toItems = (arr: Acct[]) => Object.fromEntries(arr.map((a) => [a.id, acctLabel(a)]));
  const methodItems: Record<string, string> = { STRAIGHT_LINE: t.methodStraightLine, DECLINING_BALANCE: t.methodDeclining };

  const months = parseInt(usefulLifeMonths, 10) || 0;
  const preview = useMemo(() => {
    const cost = acquisitionCost ?? 0;
    if (cost <= 0 || months <= 0) return null;
    const rows = buildDepreciationSchedule({
      acquisitionCost: cost,
      salvageValue: salvageValue ?? 0,
      usefulLifeMonths: months,
      method: method as "STRAIGHT_LINE",
      startDate: new Date(acquisitionDate),
    });
    return { first: rows[0]?.amount ?? 0, depreciable: Math.round((cost - (salvageValue ?? 0)) * 100) / 100, count: rows.length };
  }, [acquisitionCost, salvageValue, months, method, acquisitionDate]);

  async function submit() {
    setSaving(true);
    try {
      const res = await createFixedAssetAction({
        name: name.trim(),
        category: category.trim() || undefined,
        reference: reference.trim() || undefined,
        acquisitionDate: new Date(acquisitionDate),
        acquisitionCost: acquisitionCost ?? 0,
        salvageValue: salvageValue ?? 0,
        usefulLifeMonths: months,
        method: method as "STRAIGHT_LINE",
        assetAccountId,
        accumulatedAccountId,
        expenseAccountId,
        postAcquisition,
        fundingAccountId: postAcquisition ? fundingAccountId : undefined,
        notes: notes.trim() || undefined,
      });
      toast.success(t.created);
      router.push(`/assets/${res.assetId}`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader><CardTitle className="text-base">{t.detailsTitle}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.name}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t.namePlaceholder} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.category}</Label>
            <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder={t.categoryPlaceholder} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.reference}</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t.depreciationTitle}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.acquisitionCost}</Label>
            <CurrencyInput value={acquisitionCost} onValueChange={setAcquisitionCost} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.acquisitionDate}</Label>
            <Input type="date" value={acquisitionDate} onChange={(e) => setAcquisitionDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.salvageValue}</Label>
            <CurrencyInput value={salvageValue} onValueChange={setSalvageValue} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.usefulLifeMonths}</Label>
            <Input type="number" min="1" value={usefulLifeMonths} onChange={(e) => setUsefulLifeMonths(e.target.value)} className="text-right tabular-nums" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.method}</Label>
            <Select items={methodItems} value={method} onValueChange={(v) => setMethod(v ?? "STRAIGHT_LINE")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className={wide}>
                <SelectItem value="STRAIGHT_LINE">{t.methodStraightLine}</SelectItem>
                <SelectItem value="DECLINING_BALANCE">{t.methodDeclining}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {preview && (
            <div className="sm:col-span-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
              {t.previewLine
                .replace("{count}", String(preview.count))
                .replace("{first}", formatIDR(preview.first))
                .replace("{depreciable}", formatIDR(preview.depreciable))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">{t.accountsTitle}</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.assetAccount}</Label>
            <Select items={toItems(assetAccounts)} value={assetAccountId} onValueChange={(v) => setAssetAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className={wide}>
                {assetAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.accumulatedAccount}</Label>
            <Select items={toItems(accumulatedAccounts)} value={accumulatedAccountId} onValueChange={(v) => setAccumulatedAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className={wide}>
                {accumulatedAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.expenseAccount}</Label>
            <Select items={toItems(expenseAccounts)} value={expenseAccountId} onValueChange={(v) => setExpenseAccountId(v ?? "")}>
              <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className={wide}>
                {expenseAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="sm:col-span-2 flex items-center gap-2 border-t pt-3">
            <input id="post-acq" type="checkbox" checked={postAcquisition} onChange={(e) => setPostAcquisition(e.target.checked)} className="size-4 accent-primary" />
            <Label htmlFor="post-acq" className="cursor-pointer">{t.postAcquisition}</Label>
          </div>
          {postAcquisition && (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>{t.fundingAccount}</Label>
              <Select items={toItems(fundingAccounts)} value={fundingAccountId} onValueChange={(v) => setFundingAccountId(v ?? "")}>
                <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className={wide}>
                  {fundingAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{acctLabel(a)}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t.fundingAccountHint}</p>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.notes}</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button
          onClick={submit}
          disabled={saving || !name.trim() || !acquisitionCost || !assetAccountId || !accumulatedAccountId || !expenseAccountId || (postAcquisition && !fundingAccountId)}
        >
          {saving ? dict.common.saving : t.create}
        </Button>
      </div>
    </div>
  );
}
