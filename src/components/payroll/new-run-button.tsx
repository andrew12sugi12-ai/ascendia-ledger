"use client";

import { useI18n } from "@/components/i18n-provider";
import { CountField, DateField, TextField } from "@/components/ui/fields";
import { Field } from "@/components/ui/form";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionSelect } from "@/components/ui/option-select";
import { fill } from "@/lib/i18n/fill";
import { businessToday, reportYearMonth } from "@/lib/report-dates";
import { createRunSchema } from "@/lib/validation/payroll";
import { createPayrollRunAction } from "@/server/actions/payroll.actions";

export function NewRunButton({ employeeCount }: { employeeCount: number }) {
  const { dict, locale } = useI18n();
  const t = dict.payroll;
  const now = reportYearMonth();
  const months = Array.from({ length: 12 }, (_, m) => ({
    id: String(m + 1),
    label: new Date(2000, m, 1).toLocaleDateString(locale, { month: "long" }),
  }));

  return (
    <FormDialog
      button={t.newRun}
      description={fill(t.newRunHint, { n: employeeCount })}
      confirmLabel={t.createRun}
      done={t.runCreated}
      goTo={({ runId }) => `/liabilities/payroll/${runId}`}
      disabled={employeeCount === 0}
      schema={createRunSchema}
      defaultValues={{
        periodYear: now.year,
        periodMonth: now.month + 1,
        payDate: businessToday(),
        reference: "",
      }}
      action={createPayrollRunAction}
    >
      {({ control }) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="periodMonth" label={t.month}>
            {({ value, onChange, ref }) => (
              <OptionSelect
                ref={ref}
                options={months}
                value={String(value)}
                onValueChange={(id) => onChange(Number(id))}
              />
            )}
          </Field>
          <CountField control={control} name="periodYear" label={t.year} />
          <DateField control={control} name="payDate" label={t.payDate} />
          <TextField control={control} name="reference" label={t.reference} />
        </div>
      )}
    </FormDialog>
  );
}
