"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ActiveSelect } from "@/components/ui/active-select";
import { Button } from "@/components/ui/button";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect } from "@/components/ui/option-select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import {
  ACCOUNT_EXPENSE_CATEGORIES,
  ACCOUNT_TYPES,
  accountSchema,
  type AccountInput,
} from "@/lib/validation/account";
import { createAccountAction, updateAccountAction } from "@/server/actions/accounts.actions";

const LIST = "/accounts";

/** The side on which an account of this type normally grows. */
const NORMAL_SIDE = {
  ASSET: "DEBIT",
  EXPENSE: "DEBIT",
  LIABILITY: "CREDIT",
  EQUITY: "CREDIT",
  INCOME: "CREDIT",
} as const;

export function AccountForm({
  accountId,
  defaultValues,
  fixed = false,
}: {
  accountId?: string;
  defaultValues?: AccountInput;
  /** The app posts to it by itself, so only its name and notes can change. */
  fixed?: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.accounts;
  const { run, go, busy } = useAction();
  const form = useForm<AccountInput>({
    resolver: zodResolver(accountSchema),
    defaultValues: defaultValues ?? {
      code: "",
      name: "",
      type: "ASSET",
      normalBalance: "DEBIT",
      isLongTerm: false,
      isActive: true,
      notes: "",
    },
  });
  const { control } = form;
  const type = useWatch({ control, name: "type" });

  const onSubmit = (values: AccountInput) =>
    run(
      () => (accountId ? updateAccountAction(accountId, values) : createAccountAction(values)),
      () => {
        toast.success(accountId ? t.accountUpdated : t.accountCreated);
        go(LIST);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-4">
        {fixed && (
          <p className="rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground">
            {t.byTheApp}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
          <Field control={control} name="code" label={dict.common.code}>
            {(field) => <Input placeholder="1000" readOnly={fixed} {...field} />}
          </Field>
          <Field control={control} name="name" label={dict.common.name}>
            {(field) => <Input autoComplete="off" {...field} />}
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="type" label={dict.common.type}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                disabled={fixed}
                options={ACCOUNT_TYPES.map((id) => ({ id, label: dict.accountTypes[id] }))}
                value={field.value}
                onValueChange={(next) => {
                  field.onChange(next);
                  form.setValue("normalBalance", NORMAL_SIDE[next]);
                }}
              />
            )}
          </Field>
          <Field control={control} name="normalBalance" label={t.normalBalance}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                disabled={fixed}
                options={[
                  { id: "DEBIT", label: dict.common.debit },
                  { id: "CREDIT", label: dict.common.credit },
                ]}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
          {type === "EXPENSE" && (
            <Field control={control} name="expenseCategory" label={t.expenseCategory}>
              {(field) => (
                <OptionSelect
                  ref={field.ref}
                  options={ACCOUNT_EXPENSE_CATEGORIES.map((id) => ({
                    id,
                    label: dict.expenseCategories[id],
                  }))}
                  value={field.value ?? "OPERATIONAL"}
                  onValueChange={field.onChange}
                />
              )}
            </Field>
          )}
          {(type === "ASSET" || type === "LIABILITY") && (
            <Field control={control} name="isLongTerm" label={t.classification}>
              {(field) => (
                <OptionSelect
                  ref={field.ref}
                  options={[
                    { id: "current", label: t.current },
                    { id: "long", label: t.longTerm },
                  ]}
                  value={field.value ? "long" : "current"}
                  onValueChange={(id) => field.onChange(id === "long")}
                />
              )}
            </Field>
          )}
          <Field control={control} name="isActive" label={dict.common.status}>
            {(field) => (
              <ActiveSelect
                ref={field.ref}
                disabled={fixed}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        </div>
        <Field control={control} name="notes" label={t.notes} help={t.notesHint}>
          {(field) => (
            <Textarea
              rows={3}
              placeholder={t.notesPlaceholder}
              {...field}
              value={field.value ?? ""}
            />
          )}
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : accountId ? dict.common.saveChanges : t.createAccount}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
