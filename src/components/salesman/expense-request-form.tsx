"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OptionSelect } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { businessToday } from "@/lib/report-dates";
import { UPLOAD_TYPES, uploadProblem } from "@/lib/upload-rules";
import {
  EXPENSE_CATEGORIES,
  expenseClaimSchema,
  type ExpenseClaimInput,
} from "@/lib/validation/expense";
import {
  createExpenseRequestAction,
  uploadExpenseProofAction,
} from "@/server/actions/expense-requests.actions";

/** Files the claim, then its photo. A photo that fails never loses the claim. */
async function submitClaim(values: ExpenseClaimInput, file: File | null) {
  const claim = await createExpenseRequestAction(values);
  if (!claim.ok) return claim;
  if (!file) return { ok: true as const, data: { proofFailed: null } };
  const form = new FormData();
  form.set("id", claim.data.id);
  form.set("file", file);
  const proof = await uploadExpenseProofAction(form);
  return { ok: true as const, data: { proofFailed: proof.ok ? null : proof.message } };
}

export function ExpenseRequestForm({ category }: { category: ExpenseClaimInput["category"] }) {
  const { dict, locale } = useI18n();
  const t = dict.expenseReq;
  const { run, busy } = useAction();
  const form = useForm<ExpenseClaimInput>({
    resolver: zodResolver(expenseClaimSchema),
    defaultValues: { date: businessToday(), description: "", amount: 0, category },
  });
  const { control } = form;
  const [file, setFile] = useState<File | null>(null);
  // A new key empties the file field, which a form reset can't do.
  const [round, setRound] = useState(0);
  const problem = file && uploadProblem(file)?.[locale === "id" ? 1 : 0];

  const onSubmit = (values: ExpenseClaimInput) => {
    if (problem) return;
    return run(
      () => submitClaim(values, file),
      ({ proofFailed }) => {
        toast.success(t.submitted);
        if (proofFailed) toast.error(`${t.proofFailed} ${proofFailed}`, { duration: 10_000 });
        form.reset({ ...values, description: "", amount: 0 });
        setFile(null);
        setRound((n) => n + 1);
      }
    );
  };

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="grid items-start gap-4 rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <Field control={control} name="date" label={dict.common.date}>
          {(field) => (
            <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
          )}
        </Field>
        <Field
          control={control}
          name="description"
          label={dict.common.description}
          className="lg:col-span-2"
        >
          {(field) => <Input placeholder={t.descriptionPlaceholder} {...field} />}
        </Field>
        <Field control={control} name="amount" label={dict.common.amount}>
          {(field) => (
            <CurrencyInput
              ref={field.ref}
              value={field.value}
              onValueChange={(v) => field.onChange(v ?? 0)}
            />
          )}
        </Field>
        <Field control={control} name="category" label={dict.expenses.category}>
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={EXPENSE_CATEGORIES.map((id) => ({
                id,
                label: dict.expenses.categories[id],
              }))}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        </Field>
        <div className="grid gap-2 sm:col-span-2 lg:col-span-4">
          <Label htmlFor="claim-proof">
            {t.proof} <span className="text-muted-foreground">({dict.common.optional})</span>
          </Label>
          <Input
            key={round}
            id="claim-proof"
            type="file"
            accept={UPLOAD_TYPES.join()}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className={problem ? "text-sm text-destructive" : "text-xs text-muted-foreground"}>
            {problem || dict.payments.proofHint}
          </p>
        </div>
        <Button type="submit" disabled={busy} className="sm:col-span-2 lg:col-span-1 lg:mt-5.5">
          {busy ? dict.common.saving : t.submit}
        </Button>
      </form>
    </Form>
  );
}
