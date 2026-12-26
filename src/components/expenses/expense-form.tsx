"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { BankNote } from "@/components/bank/bank-note";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { businessToday } from "@/lib/report-dates";
import { EXPENSE_CATEGORIES, expenseSchema, type ExpenseInput } from "@/lib/validation/expense";
import { recordExpenseAction } from "@/server/actions/expenses.actions";
import type { BankPrefill } from "@/server/services/bank.service";

export function ExpenseForm({
  accounts,
  bankLine,
}: {
  accounts: Option[];
  /** The line of the bank statement this expense is recorded from. */
  bankLine?: BankPrefill;
}) {
  const { dict } = useI18n();
  const { run, go, busy } = useAction();
  const form = useForm<ExpenseInput>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      date: bankLine?.date ?? businessToday(),
      description: bankLine?.description.slice(0, 300) ?? "",
      amount: bankLine?.amount ?? 0,
      category: "OPERATIONAL",
      paidFromAccountId: bankLine?.accountId ?? "",
    },
  });
  const { control } = form;

  const onSubmit = (values: ExpenseInput) =>
    run(
      () => recordExpenseAction(values),
      () => {
        toast.success(dict.expenses.expenseRecorded);
        if (bankLine) return go(bankLine.back);
        // The next receipt is often from the same day, category and account.
        form.reset({ ...values, description: "", amount: 0 });
      }
    );

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="grid items-start gap-4 rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-6"
      >
        {bankLine && (
          <div className="sm:col-span-full">
            <BankNote line={bankLine} />
          </div>
        )}
        <Field control={control} name="date" label={dict.common.date}>
          {(field) => (
            <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
          )}
        </Field>
        <Field
          control={control}
          name="description"
          label={dict.common.description}
          className="lg:col-span-3"
        >
          {(field) => <Input placeholder={dict.expenses.descriptionPlaceholder} {...field} />}
        </Field>
        <Field
          control={control}
          name="amount"
          label={dict.common.amount}
          className="lg:col-span-2"
        >
          {(field) => (
            <CurrencyInput
              ref={field.ref}
              value={field.value}
              onValueChange={(v) => field.onChange(v ?? 0)}
            />
          )}
        </Field>
        <Field
          control={control}
          name="category"
          label={dict.expenses.category}
          className="lg:col-span-2"
        >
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
        <Field
          control={control}
          name="paidFromAccountId"
          label={dict.expenses.paidFrom}
          className="lg:col-span-3"
        >
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={accounts}
              placeholder={dict.payments.selectAccount}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        </Field>
        <Button type="submit" disabled={busy} className="sm:col-span-2 lg:col-span-1 lg:mt-6">
          {busy ? dict.common.saving : dict.expenses.addExpense}
        </Button>
      </form>
    </Form>
  );
}
