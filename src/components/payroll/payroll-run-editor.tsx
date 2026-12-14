"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { updatePayrollRunItemsAction, postPayrollRunAction } from "@/server/actions/payroll.actions";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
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

type Item = {
  employeeId: string | null;
  employeeName: string;
  position: string | null;
  grossSalary: number;
  allowances: number;
  bonus: number;
  deductionBpjs: number;
  deductionPph21: number;
  deductionOther: number;
};

type Acct = { id: string; code: string; name: string };

const r2 = (n: number) => Math.round(n * 100) / 100;
const net = (i: Item) => r2(i.grossSalary + i.allowances + i.bonus - i.deductionBpjs - i.deductionPph21 - i.deductionOther);

export function PayrollRunEditor({
  runId,
  initialItems,
  cashBankAccounts,
}: {
  runId: string;
  initialItems: Item[];
  cashBankAccounts: Acct[];
}) {
  const { dict } = useI18n();
  const t = dict.payroll;
  const router = useRouter();
  const [items, setItems] = useState<Item[]>(initialItems);
  const [saving, setSaving] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [posting, setPosting] = useState(false);
  const [cashAccountId, setCashAccountId] = useState(cashBankAccounts[0]?.id ?? "");

  function patch(idx: number, field: keyof Item, value: number | string) {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, [field]: value } : it)));
  }
  function addRow() {
    setItems((prev) => [
      ...prev,
      { employeeId: null, employeeName: "", position: null, grossSalary: 0, allowances: 0, bonus: 0, deductionBpjs: 0, deductionPph21: 0, deductionOther: 0 },
    ]);
  }
  function removeRow(idx: number) {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  }

  const totals = items.reduce(
    (a, i) => ({
      gross: a.gross + i.grossSalary + i.allowances + i.bonus,
      bpjs: a.bpjs + i.deductionBpjs,
      pph21: a.pph21 + i.deductionPph21,
      other: a.other + i.deductionOther,
      net: a.net + net(i),
    }),
    { gross: 0, bpjs: 0, pph21: 0, other: 0, net: 0 }
  );

  const payload = () =>
    items
      .filter((i) => i.employeeName.trim())
      .map((i) => ({
        employeeId: i.employeeId,
        employeeName: i.employeeName.trim(),
        position: i.position,
        grossSalary: i.grossSalary || 0,
        allowances: i.allowances || 0,
        bonus: i.bonus || 0,
        deductionBpjs: i.deductionBpjs || 0,
        deductionPph21: i.deductionPph21 || 0,
        deductionOther: i.deductionOther || 0,
      }));

  async function saveDraft() {
    setSaving(true);
    try {
      await updatePayrollRunItemsAction({ runId, items: payload() });
      toast.success(t.draftSaved);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  async function post() {
    setPosting(true);
    try {
      // persist edits first, then post
      await updatePayrollRunItemsAction({ runId, items: payload() });
      await postPayrollRunAction({ runId, cashAccountId });
      toast.success(t.runPosted);
      setPostOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setPosting(false);
    }
  }

  const num = "h-8 w-28 text-right tabular-nums";

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground [&>th]:px-2 [&>th]:py-2 [&>th]:text-xs [&>th]:font-medium">
              <th className="text-left">{t.employeeName}</th>
              <th className="text-right">{t.gross}</th>
              <th className="text-right">{t.allowances}</th>
              <th className="text-right">{t.bonus}</th>
              <th className="text-right">{t.bpjs}</th>
              <th className="text-right">{t.pph21}</th>
              <th className="text-right">{t.otherDeduction}</th>
              <th className="text-right">{t.net}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, idx) => (
              <tr key={idx} className="border-b [&>td]:px-2 [&>td]:py-1.5 last:border-b-0">
                <td className="min-w-40">
                  <Input
                    value={it.employeeName}
                    onChange={(e) => patch(idx, "employeeName", e.target.value)}
                    className="h-8"
                    readOnly={!!it.employeeId}
                  />
                </td>
                <td><CurrencyInput value={it.grossSalary} onValueChange={(v) => patch(idx, "grossSalary", v ?? 0)} className={num} /></td>
                <td><CurrencyInput value={it.allowances} onValueChange={(v) => patch(idx, "allowances", v ?? 0)} className={num} /></td>
                <td><CurrencyInput value={it.bonus} onValueChange={(v) => patch(idx, "bonus", v ?? 0)} className={num} /></td>
                <td><CurrencyInput value={it.deductionBpjs} onValueChange={(v) => patch(idx, "deductionBpjs", v ?? 0)} className={num} /></td>
                <td><CurrencyInput value={it.deductionPph21} onValueChange={(v) => patch(idx, "deductionPph21", v ?? 0)} className={num} /></td>
                <td><CurrencyInput value={it.deductionOther} onValueChange={(v) => patch(idx, "deductionOther", v ?? 0)} className={num} /></td>
                <td className="text-right font-medium tabular-nums whitespace-nowrap">{formatIDR(net(it))}</td>
                <td className="text-right">
                  <Button variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground" onClick={() => removeRow(idx)}>
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr><td colSpan={9} className="px-2 py-6 text-center text-muted-foreground">{t.noItems}</td></tr>
            )}
          </tbody>
          <tfoot>
            <tr className="border-t font-semibold [&>td]:px-2 [&>td]:py-2 [&>td]:text-right [&>td]:tabular-nums">
              <td className="text-left">{dict.common.total}</td>
              <td>{formatIDR(totals.gross)}</td>
              <td></td>
              <td></td>
              <td>{formatIDR(totals.bpjs)}</td>
              <td>{formatIDR(totals.pph21)}</td>
              <td>{formatIDR(totals.other)}</td>
              <td>{formatIDR(totals.net)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="outline" size="sm" onClick={addRow}>
          <Plus className="size-4" /> {t.addPerson}
        </Button>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={saveDraft} disabled={saving || posting}>
            {saving ? dict.common.saving : t.saveDraft}
          </Button>
          <Dialog open={postOpen} onOpenChange={setPostOpen}>
            <DialogTrigger render={<Button disabled={items.length === 0} />}>{t.postRun}</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.postRun}</DialogTitle>
                <DialogDescription>{t.postHint}</DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-2 rounded-md border bg-muted/40 p-3 text-sm">
                  <span>{t.totalNet}</span><span className="text-right font-semibold tabular-nums">{formatIDR(totals.net)}</span>
                  <span className="text-muted-foreground">{t.totalDeductions}</span>
                  <span className="text-right tabular-nums text-muted-foreground">{formatIDR(totals.bpjs + totals.pph21 + totals.other)}</span>
                </div>
                <div className="space-y-1.5">
                  <Label>{t.payFrom}</Label>
                  <Select
                    items={Object.fromEntries(cashBankAccounts.map((a) => [a.id, `${a.code} · ${a.name}`]))}
                    value={cashAccountId}
                    onValueChange={(v) => setCashAccountId(v ?? "")}
                  >
                    <SelectTrigger><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent alignItemWithTrigger={false} className="w-auto min-w-(--anchor-width) max-w-[22rem]">
                      {cashBankAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button onClick={post} disabled={posting || !cashAccountId}>
                  {posting ? dict.common.saving : t.confirmPost}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </div>
  );
}
