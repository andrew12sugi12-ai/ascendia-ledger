"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { BankNote } from "@/components/bank/bank-note";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import {
  Field,
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { businessToday } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { journalEntrySchema, type JournalEntryInput } from "@/lib/validation/journal";
import { createJournalEntryAction, updateJournalEntryAction } from "@/server/actions/journal.actions";
import type { BankPrefill } from "@/server/services/bank.service";

const EMPTY_LINE = { accountId: "", debit: 0, credit: 0, description: "" };
/** Money that comes in is a debit on the bank's own line, and a credit on the other. */
const sides = ({ amount, moneyIn }: BankPrefill, own: boolean) =>
  moneyIn === own ? { debit: amount, credit: 0 } : { debit: 0, credit: amount };
const COLUMNS =
  "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_9.5rem_9.5rem_2rem]";

export function JournalEntryForm({
  accounts,
  bankLine,
  entry,
}: {
  accounts: Option[];
  /** The line of the bank statement this entry is recorded from. */
  bankLine?: BankPrefill;
  /** The entry being edited. */
  entry?: { id: string; values: JournalEntryInput };
}) {
  const { dict } = useI18n();
  const t = dict.journal;
  const { run, go, busy } = useAction();

  const form = useForm<JournalEntryInput>({
    resolver: zodResolver(journalEntrySchema),
    defaultValues:
      entry?.values ??
      (bankLine
        ? {
            date: bankLine.date,
            memo: bankLine.description,
            reference: "",
            lines: [
              { ...EMPTY_LINE, accountId: bankLine.accountId, ...sides(bankLine, true) },
              { ...EMPTY_LINE, ...sides(bankLine, false) },
            ],
          }
        : {
            date: businessToday(),
            memo: "",
            reference: "",
            lines: [EMPTY_LINE, EMPTY_LINE],
          }),
  });
  const { control } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });

  const lines = form.watch("lines");
  const totalDebit = lines.reduce((sum, l) => sum + (l.debit || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (l.credit || 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01 && totalDebit > 0;

  const onSubmit = (values: JournalEntryInput) =>
    run(
      () => (entry ? updateJournalEntryAction(entry.id, values) : createJournalEntryAction(values)),
      ({ id }) => {
        toast.success(entry ? t.entryUpdated : t.entryCreated);
        go(bankLine?.back ?? `/journal-entries/${id}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {bankLine && <BankNote line={bankLine} />}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field control={control} name="date" label={dict.common.date}>
            {(field) => (
              <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
            )}
          </Field>
          <Field control={control} name="reference" label={dict.common.reference}>
            {(field) => <Input placeholder={dict.common.optional} {...field} />}
          </Field>
          <Field control={control} name="memo" label={dict.common.memo}>
            {(field) => <Input placeholder={dict.common.optional} {...field} />}
          </Field>
        </div>

        <div className="space-y-3">
          <div
            className={cn(
              "hidden gap-3 border-b pb-2 text-sm font-medium text-muted-foreground sm:grid",
              COLUMNS
            )}
          >
            <span>{dict.common.account}</span>
            <span>{dict.common.description}</span>
            <span className="text-right">{dict.common.debit}</span>
            <span className="text-right">{dict.common.credit}</span>
          </div>
          {fields.map((row, i) => (
            <div key={row.id} className={cn("grid items-start gap-3 border-b pb-3", COLUMNS)}>
              <FormField
                control={control}
                name={`lines.${i}.accountId`}
                render={({ field }) => (
                  <FormItem className="col-span-3 gap-1 sm:col-span-1">
                    <FormLabel className="sr-only">{dict.common.account}</FormLabel>
                    <FormControl>
                      <SearchSelect
                        ref={field.ref}
                        options={accounts}
                        placeholder={t.selectAccount}
                        value={field.value}
                        onValueChange={field.onChange}
                      />
                    </FormControl>
                    <FormMessage className="text-xs" />
                  </FormItem>
                )}
              />
              <FormField
                control={control}
                name={`lines.${i}.description`}
                render={({ field }) => (
                  <FormItem className="col-span-3 gap-1 sm:col-span-1">
                    <FormLabel className="sr-only">{dict.common.description}</FormLabel>
                    <FormControl>
                      <Input placeholder={dict.common.description} {...field} />
                    </FormControl>
                  </FormItem>
                )}
              />
              {(["debit", "credit"] as const).map((side) => (
                <FormField
                  key={side}
                  control={control}
                  name={`lines.${i}.${side}`}
                  render={({ field }) => (
                    <FormItem className="gap-1">
                      <FormLabel className="text-xs text-muted-foreground sm:sr-only">
                        {dict.common[side]}
                      </FormLabel>
                      <FormControl>
                        <CurrencyInput
                          ref={field.ref}
                          value={field.value}
                          onValueChange={(v) => {
                            field.onChange(v ?? 0);
                            // A line is one or the other.
                            if (v) form.setValue(`lines.${i}.${side === "debit" ? "credit" : "debit"}`, 0);
                          }}
                        />
                      </FormControl>
                      <FormMessage className="text-xs" />
                    </FormItem>
                  )}
                />
              ))}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="self-end sm:self-start"
                aria-label={dict.common.removeLine}
                disabled={fields.length <= 2}
                onClick={() => remove(i)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" size="sm" onClick={() => append(EMPTY_LINE)}>
            <Plus className="size-4" />
            {dict.common.addLine}
          </Button>
        </div>

        <div className="flex flex-wrap justify-end gap-x-6 gap-y-1 rounded-md border p-4 text-sm">
          <p>
            {t.totalDebit}: <span className="font-medium tabular-nums">{formatIDR(totalDebit)}</span>
          </p>
          <p>
            {t.totalCredit}:{" "}
            <span className="font-medium tabular-nums">{formatIDR(totalCredit)}</span>
          </p>
          <p className={cn("font-medium", isBalanced ? "text-success" : "text-destructive")}>
            {isBalanced ? t.balanced : t.notBalanced}
          </p>
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={busy || !isBalanced}>
            {busy ? dict.common.saving : entry ? dict.common.saveChanges : t.createEntry}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go(entry ? `/journal-entries/${entry.id}` : "/journal-entries")}
          >
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
