"use client";

import { useEffect } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CountField,
  DateField,
  MoneyField,
  NoteField,
  PercentField,
  SelectField,
  TextField,
} from "@/components/ui/fields";
import { Form } from "@/components/ui/form";
import type { Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { addMonths } from "@/lib/loan-schedule";
import { businessToday } from "@/lib/report-dates";
import { loanSchema, type LoanFormInput } from "@/lib/validation/loan";
import { createLoanAction } from "@/server/actions/loans.actions";

const LIST = "/liabilities/loans";

const choices = <K extends string>(labels: Record<K, string>) =>
  Object.entries<string>(labels).map(([id, label]) => ({ id, label }));

export function LoanForm({
  loanAccounts,
  cashBankAccounts,
  expenseAccounts,
  loanAccountId,
  interestAccountId,
}: {
  loanAccounts: Option[];
  cashBankAccounts: Option[];
  expenseAccounts: Option[];
  /** The usual ones, already chosen. */
  loanAccountId: string;
  interestAccountId: string;
}) {
  const { dict } = useI18n();
  const t = dict.loans;
  const { run, go, busy } = useAction();
  const form = useForm<LoanFormInput>({
    resolver: zodResolver(loanSchema),
    defaultValues: {
      reference: "",
      lenderName: "",
      lenderType: "BANK",
      principal: 0,
      rateType: "FIXED",
      interestMethod: "ANUITAS",
      frequency: "MONTHLY",
      termMonths: 12,
      startDate: businessToday(),
      loanAccountId,
      disbursementAccountId: "",
      interestAccountId,
      notes: "",
    },
  });
  const { control, setValue } = form;
  const [startDate, frequency, termMonths] = useWatch({
    control,
    name: ["startDate", "frequency", "termMonths"],
  });

  // The first due date follows the other fields until someone changes it.
  const changed = !!form.formState.dirtyFields.firstDueDate;
  const months = frequency === "BULLET" ? termMonths : frequency === "QUARTERLY" ? 3 : 1;
  useEffect(() => {
    if (!changed && startDate && months) setValue("firstDueDate", addMonths(startDate, months));
  }, [changed, startDate, months, setValue]);

  const onSubmit = (values: LoanFormInput) =>
    run(
      () => createLoanAction(values),
      ({ loanId }) => {
        toast.success(t.created);
        go(`${LIST}/${loanId}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.detailsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField
              control={control}
              name="lenderName"
              label={t.lenderName}
              placeholder={t.lenderNamePlaceholder}
            />
            <SelectField
              control={control}
              name="lenderType"
              label={t.lenderType}
              options={choices(dict.lenderTypes)}
            />
            <TextField
              control={control}
              name="reference"
              label={t.reference}
              placeholder={dict.common.optional}
              className="sm:col-span-2"
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.termsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <MoneyField control={control} name="principal" label={t.principal} />
            <PercentField control={control} name="annualInterestRate" label={t.annualRate} />
            <SelectField
              control={control}
              name="rateType"
              label={t.rateType}
              options={choices(dict.rateTypes)}
            />
            <SelectField
              control={control}
              name="interestMethod"
              label={t.interestMethod}
              options={choices(dict.loanMethods)}
            />
            <SelectField
              control={control}
              name="frequency"
              label={t.frequency}
              options={choices(dict.loanFrequencies)}
            />
            <CountField control={control} name="termMonths" label={t.termMonths} />
            <DateField control={control} name="startDate" label={t.startDate} />
            <DateField
              control={control}
              name="firstDueDate"
              label={frequency === "BULLET" ? t.maturityDate : t.firstDueDate}
              help={t.firstDueDateHelp}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.accountsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <SelectField
              control={control}
              name="disbursementAccountId"
              label={t.disbursementAccount}
              help={t.disbursementAccountHint}
              options={cashBankAccounts}
            />
            <SelectField
              control={control}
              name="loanAccountId"
              label={t.loanAccount}
              help={t.loanAccountHint}
              options={loanAccounts}
            />
            <SelectField
              control={control}
              name="interestAccountId"
              label={t.interestAccount}
              help={t.interestAccountHint}
              options={expenseAccounts}
              className="sm:col-span-2"
            />
            <NoteField
              control={control}
              name="notes"
              label={t.notes}
              className="sm:col-span-2"
            />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.create}
          </Button>
        </div>
      </form>
    </Form>
  );
}
