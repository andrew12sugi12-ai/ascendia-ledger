"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { MoneyField, SelectField, TextField } from "@/components/ui/fields";
import { Form } from "@/components/ui/form";
import type { Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { cn } from "@/lib/utils";
import { postRunSchema, type PostRunInput } from "@/lib/validation/payroll";
import { postPayrollRunAction, updatePayrollRunItemsAction } from "@/server/actions/payroll.actions";

type Item = PostRunInput["items"][number];

const earned = (i: Item) => i.grossSalary + i.allowances + i.bonus;
const deducted = (i: Item) => i.deductionBpjs + i.deductionPph21 + i.deductionOther;

/** The figures of a payroll that isn't posted yet. */
export function PayrollRunEditor({
  runId,
  items,
  accounts,
}: {
  runId: string;
  items: Item[];
  /** Cash and bank. */
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.payroll;
  const { run, busy } = useAction();
  const form = useForm<PostRunInput>({
    resolver: zodResolver(postRunSchema),
    defaultValues: { runId, items, cashAccountId: accounts[0]?.id ?? "" },
  });
  const { control } = form;
  const people = useFieldArray({ control, name: "items" });
  const values = useWatch({ control, name: "items" });

  const saveDraft = form.handleSubmit((v) =>
    run(
      () => updatePayrollRunItemsAction(v),
      () => toast.success(t.draftSaved)
    )
  );
  const post = form.handleSubmit((v) =>
    run(
      () => postPayrollRunAction(v),
      () => toast.success(t.runPosted)
    )
  );

  const pay = values.reduce((sum, i) => sum + earned(i), 0);
  const deductions = values.reduce((sum, i) => sum + deducted(i), 0);

  return (
    <Form {...form}>
      <form noValidate onSubmit={post} className="space-y-4">
        <ul className="divide-y rounded-xl border bg-card">
          {people.fields.map((person, n) => {
            const net = values[n] ? earned(values[n]) - deducted(values[n]) : 0;
            return (
              <li key={person.id} className="space-y-3 p-4">
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1">
                    {person.employeeId ? (
                      <>
                        <p className="font-medium wrap-anywhere">{person.employeeName}</p>
                        <p className="text-xs text-muted-foreground">{person.position}</p>
                      </>
                    ) : (
                      <TextField
                        control={control}
                        name={`items.${n}.employeeName`}
                        label={dict.common.name}
                        className="max-w-xs"
                      />
                    )}
                  </div>
                  <p className="text-right">
                    <span className="block text-xs text-muted-foreground">{t.net}</span>
                    <span className={cn("font-semibold tabular-nums", net < 0 && "text-destructive")}>
                      {formatIDR(net)}
                    </span>
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={fill(t.removePerson, { name: person.employeeName })}
                    onClick={() => people.remove(n)}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  <MoneyField control={control} name={`items.${n}.grossSalary`} label={t.gross} />
                  <MoneyField
                    control={control}
                    name={`items.${n}.allowances`}
                    label={t.allowances}
                  />
                  <MoneyField control={control} name={`items.${n}.bonus`} label={t.bonus} />
                  <MoneyField control={control} name={`items.${n}.deductionBpjs`} label={t.bpjs} />
                  <MoneyField
                    control={control}
                    name={`items.${n}.deductionPph21`}
                    label={t.pph21}
                  />
                  <MoneyField
                    control={control}
                    name={`items.${n}.deductionOther`}
                    label={t.otherDeduction}
                  />
                </div>
              </li>
            );
          })}
          {people.fields.length === 0 && (
            <li className="p-6 text-center text-sm text-muted-foreground">{t.noItems}</li>
          )}
          <li className="p-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                people.append({
                  employeeId: null,
                  employeeName: "",
                  position: null,
                  grossSalary: 0,
                  allowances: 0,
                  bonus: 0,
                  deductionBpjs: 0,
                  deductionPph21: 0,
                  deductionOther: 0,
                })
              }
            >
              <Plus /> {t.addPerson}
            </Button>
          </li>
        </ul>

        <div className="grid gap-6 rounded-xl border bg-card p-4 md:grid-cols-2">
          <dl className="space-y-2 text-sm">
            {[
              [t.pay, pay],
              [t.totalDeductions, deductions],
              [t.net, pay - deductions],
            ].map(([label, amount]) => (
              <div
                key={label}
                className="flex justify-between gap-4 last:border-t last:pt-2 last:font-semibold"
              >
                <dt>{label}</dt>
                <dd className="tabular-nums">{formatIDR(amount)}</dd>
              </div>
            ))}
          </dl>
          <div className="space-y-4">
            <SelectField
              control={control}
              name="cashAccountId"
              label={t.payFrom}
              help={t.postHint}
              options={accounts}
            />
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" disabled={busy} onClick={saveDraft}>
                {t.saveDraft}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? dict.common.saving : t.postRun}
              </Button>
            </div>
          </div>
        </div>
      </form>
    </Form>
  );
}
