"use client";

import type { ComponentProps } from "react";
import type { Control, FieldPath, FieldValues } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import { DateField, MoneyField, SelectField, TextField } from "@/components/ui/fields";
import { FormDialog } from "@/components/ui/form-dialog";
import type { Option } from "@/components/ui/option-select";
import type { Button } from "@/components/ui/button";
import { businessToday } from "@/lib/report-dates";
import {
  EXPENSE_CATEGORIES,
  expenseSchema,
  recurringExpenseSchema,
  type ExpenseInput,
  type RecurringExpenseInput,
} from "@/lib/validation/expense";
import {
  recordRecurringExpenseAction,
  saveRecurringExpenseAction,
} from "@/server/actions/recurring-expenses.actions";

/** The fields that both forms have. */
function ExpenseFields<T extends FieldValues>({
  control,
  accounts,
}: {
  control: Control<T>;
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const name = (field: Exclude<keyof ExpenseInput, "date">) => field as unknown as FieldPath<T>;
  return (
    <>
      <TextField
        control={control}
        name={name("description")}
        label={dict.common.description}
        placeholder={dict.recurring.placeholder}
      />
      <MoneyField control={control} name={name("amount")} label={dict.common.amount} />
      <SelectField
        control={control}
        name={name("category")}
        label={dict.expenses.category}
        options={EXPENSE_CATEGORIES.map((id) => ({ id, label: dict.expenses.categories[id] }))}
      />
      <SelectField
        control={control}
        name={name("paidFromAccountId")}
        label={dict.expenses.paidFrom}
        options={accounts}
      />
    </>
  );
}

type Look = Pick<ComponentProps<typeof Button>, "variant" | "size">;

/** Make a repeating expense, or change one. */
export function RecurringExpenseDialog({
  expense,
  accounts,
  ...look
}: Look & {
  expense?: { id: string; values: RecurringExpenseInput };
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.recurring;
  return (
    <FormDialog
      {...look}
      button={expense ? dict.common.edit : t.add}
      title={expense ? t.edit : t.add}
      confirmLabel={dict.common.saveChanges}
      schema={recurringExpenseSchema}
      defaultValues={
        expense?.values ?? {
          description: "",
          amount: 0,
          category: "FIXED",
          paidFromAccountId: "",
          firstDate: businessToday(),
        }
      }
      action={(values) => saveRecurringExpenseAction(expense?.id ?? null, values)}
      done={t.saved}
    >
      {({ control }) => (
        <>
          <ExpenseFields control={control} accounts={accounts} />
          <DateField
            control={control}
            name="firstDate"
            label={t.firstDate}
            help={t.firstDateHelp}
          />
        </>
      )}
    </FormDialog>
  );
}

/** Check what was prepared for a month, and put it in the books. */
export function RecordRecurringExpense({
  expenseId,
  month,
  values,
  accounts,
}: {
  expenseId: string;
  month: string;
  values: ExpenseInput;
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.recurring;
  return (
    <FormDialog
      size="sm"
      button={t.record}
      title={t.recordTitle}
      description={t.recordHelp}
      confirmLabel={t.record}
      schema={expenseSchema}
      defaultValues={values}
      action={(input) => recordRecurringExpenseAction(expenseId, month, input)}
      done={dict.expenses.expenseRecorded}
    >
      {({ control }) => (
        <>
          <ExpenseFields control={control} accounts={accounts} />
          <DateField control={control} name="date" label={t.paidOn} />
        </>
      )}
    </FormDialog>
  );
}
