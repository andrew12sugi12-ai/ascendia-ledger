"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createPayrollRunAction } from "@/server/actions/payroll.actions";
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

export function NewRunButton({ activeEmployeeCount }: { activeEmployeeCount: number }) {
  const { dict, locale } = useI18n();
  const t = dict.payroll;
  const router = useRouter();
  const now = new Date();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(String(now.getMonth() + 1));
  const [year, setYear] = useState(String(now.getFullYear()));
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [saving, setSaving] = useState(false);

  const monthItems: Record<string, string> = {};
  for (let m = 1; m <= 12; m++) {
    monthItems[String(m)] = new Date(2000, m - 1, 1).toLocaleDateString(locale === "id" ? "id-ID" : "en-US", { month: "long" });
  }

  async function submit() {
    setSaving(true);
    try {
      const res = await createPayrollRunAction({
        periodYear: parseInt(year, 10),
        periodMonth: parseInt(month, 10),
        payDate: new Date(payDate),
        reference: reference.trim() || undefined,
      });
      toast.success(t.runCreated);
      setOpen(false);
      router.push(`/liabilities/payroll/${res.runId}`);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>{t.newRun}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.newRun}</DialogTitle>
          <DialogDescription>
            {activeEmployeeCount > 0 ? t.newRunHint.replace("{n}", String(activeEmployeeCount)) : t.newRunNoEmployees}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>{t.month}</Label>
            <Select items={monthItems} value={month} onValueChange={(v) => setMonth(v ?? month)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="w-auto min-w-(--anchor-width)">
                {Object.entries(monthItems).map(([v, label]) => (
                  <SelectItem key={v} value={v}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{t.year}</Label>
            <Input type="number" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.payDate}</Label>
            <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.reference}</Label>
            <Input value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving || activeEmployeeCount === 0}>
            {saving ? dict.common.saving : t.createRun}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
