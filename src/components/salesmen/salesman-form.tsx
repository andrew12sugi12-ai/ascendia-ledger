"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ActiveSelect } from "@/components/ui/active-select";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { salesmanSchema, type SalesmanInput } from "@/lib/validation/salesman";
import { createSalesmanAction, updateSalesmanAction } from "@/server/actions/salesmen.actions";

const LIST = "/salesmen";
const NO_LOGIN = "none";

export function SalesmanForm({
  salesmanId,
  defaultValues,
  users,
}: {
  salesmanId?: string;
  defaultValues?: SalesmanInput;
  /** The logins that can be linked. */
  users: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.salesmen;
  const { run, go, busy } = useAction();
  const form = useForm<SalesmanInput>({
    resolver: zodResolver(salesmanSchema),
    defaultValues: defaultValues ?? {
      name: "",
      phone: "",
      monthlyTarget: 0,
      isActive: true,
      userId: "",
    },
  });
  const { control } = form;

  const onSubmit = (values: SalesmanInput) =>
    run(
      () => (salesmanId ? updateSalesmanAction(salesmanId, values) : createSalesmanAction(values)),
      () => {
        toast.success(salesmanId ? t.updated : t.created);
        go(LIST);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-lg space-y-4">
        <Field control={control} name="name" label={dict.common.name}>
          {(field) => <Input placeholder={t.namePlaceholder} autoComplete="off" {...field} />}
        </Field>
        <Field control={control} name="phone" label={dict.common.phone}>
          {(field) => (
            <Input
              type="tel"
              placeholder={dict.common.optional}
              autoComplete="off"
              {...field}
              value={field.value ?? ""}
            />
          )}
        </Field>
        <Field
          control={control}
          name="monthlyTarget"
          label={t.monthlyTarget}
          help={t.monthlyTargetHelp}
        >
          {(field) => (
            <CurrencyInput
              ref={field.ref}
              value={field.value}
              onValueChange={(v) => field.onChange(v ?? 0)}
            />
          )}
        </Field>
        <Field control={control} name="userId" label={t.loginAccount} help={t.loginAccountHelp}>
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={[{ id: NO_LOGIN, label: t.noLoginAccount }, ...users]}
              value={field.value || NO_LOGIN}
              onValueChange={(id) => field.onChange(id === NO_LOGIN ? "" : id)}
            />
          )}
        </Field>
        <Field control={control} name="isActive" label={dict.common.status}>
          {(field) => (
            <ActiveSelect ref={field.ref} value={field.value} onValueChange={field.onChange} />
          )}
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : salesmanId ? dict.common.saveChanges : t.create}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
