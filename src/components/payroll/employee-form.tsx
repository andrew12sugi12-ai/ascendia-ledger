"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createEmployeeAction, updateEmployeeAction } from "@/server/actions/payroll.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type Employee = {
  id: string;
  name: string;
  position: string | null;
  baseSalary: number;
  active: boolean;
  npwp: string | null;
  notes: string | null;
};

export function EmployeeFormButton({ employee }: { employee?: Employee }) {
  const { dict } = useI18n();
  const t = dict.payroll;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(employee?.name ?? "");
  const [position, setPosition] = useState(employee?.position ?? "");
  const [baseSalary, setBaseSalary] = useState<number | undefined>(employee?.baseSalary ?? undefined);
  const [active, setActive] = useState(employee?.active ?? true);
  const [npwp, setNpwp] = useState(employee?.npwp ?? "");
  const [notes, setNotes] = useState(employee?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        position: position.trim() || undefined,
        baseSalary: baseSalary ?? 0,
        active,
        npwp: npwp.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      if (employee) await updateEmployeeAction(employee.id, payload);
      else await createEmployeeAction(payload);
      toast.success(employee ? t.employeeUpdated : t.employeeCreated);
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
      <DialogTrigger
        render={<Button size={employee ? "sm" : "default"} variant={employee ? "outline" : "default"} className={employee ? "h-8" : ""} />}
      >
        {employee ? dict.common.edit : t.addEmployee}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{employee ? t.editEmployee : t.addEmployee}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.employeeName}</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.position}</Label>
            <Input value={position} onChange={(e) => setPosition(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.baseSalary}</Label>
            <CurrencyInput value={baseSalary} onValueChange={setBaseSalary} />
          </div>
          <div className="space-y-1.5">
            <Label>{t.npwp}</Label>
            <Input value={npwp} onChange={(e) => setNpwp(e.target.value)} />
          </div>
          <div className="flex items-end gap-2 pb-1">
            <input
              id="emp-active"
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="size-4 accent-primary"
            />
            <Label htmlFor="emp-active" className="cursor-pointer">{t.activeEmployee}</Label>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{t.notes}</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving || !name.trim()}>
            {saving ? dict.common.saving : dict.common.saveChanges}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
