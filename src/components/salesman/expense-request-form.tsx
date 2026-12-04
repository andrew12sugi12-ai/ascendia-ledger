"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import {
  createExpenseRequestAction,
  uploadExpenseProofAction,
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

type Category = (typeof EXPENSE_CATEGORIES)[number];

export function ExpenseRequestForm() {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.expenseReq;

  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState(0);
  const [category, setCategory] = useState<Category>("SALES");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);

  const categoryItems = Object.fromEntries(
    EXPENSE_CATEGORIES.map((c) => [c, dict.expenses.categories[c]])
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim() || amount <= 0) {
      toast.error(t.fillAll);
      return;
    }
    setBusy(true);
    const res = await createExpenseRequestAction({
      date: new Date(date),
      description: description.trim(),
      amount,
      category,
    });
    if (res.ok && file) {
      const fd = new FormData();
      fd.set("id", res.id);
      fd.set("file", file);
      const up = await uploadExpenseProofAction(fd);
      if (!up.ok) toast.error(up.message);
    }
    setBusy(false);
    if (res.ok) {
      toast.success(t.submitted);
      setDescription("");
      setAmount(0);
      setFile(null);
      router.refresh();
    } else {
      toast.error(res.message);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="grid items-end gap-3 rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-5"
    >
      <div className="space-y-1.5">
        <Label>{dict.common.date}</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="space-y-1.5 lg:col-span-2">
        <Label>{dict.common.description}</Label>
        <Input
          placeholder={t.descriptionPlaceholder}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label>{dict.common.amount}</Label>
        <CurrencyInput value={amount} onValueChange={(v) => setAmount(v ?? 0)} />
      </div>
      <div className="space-y-1.5">
        <Label>{dict.expenses.category}</Label>
        <Select
          items={categoryItems}
          value={category}
          onValueChange={(v) => setCategory(v as Category)}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder={dict.expenses.category} />
          </SelectTrigger>
          <SelectContent>
            {EXPENSE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {dict.expenses.categories[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5 sm:col-span-2 lg:col-span-5">
        <Label>
          {t.proof} <span className="text-muted-foreground">({dict.common.optional})</span>
        </Label>
        <Input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </div>
      <Button type="submit" disabled={busy} className="sm:col-span-2 lg:col-span-5">
        {busy ? dict.common.saving : t.submit}
      </Button>
    </form>
  );
}
