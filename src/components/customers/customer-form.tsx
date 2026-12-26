"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ContactFields, ContactStatusFields } from "@/components/contacts/contact-fields";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { customerSchema, type CustomerInput } from "@/lib/validation/customer";
import { createCustomerAction, updateCustomerAction } from "@/server/actions/customers.actions";

const NOBODY = "none";

export function CustomerForm({
  customerId,
  defaultValues,
  salesmen,
}: {
  customerId?: string;
  defaultValues?: CustomerInput;
  salesmen: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.contacts;
  const { run, go, busy } = useAction();
  const form = useForm<CustomerInput>({
    resolver: zodResolver(customerSchema),
    defaultValues: defaultValues ?? {
      name: "",
      contactName: "",
      phone: "",
      email: "",
      address: "",
      province: "",
      city: "",
      npwp: "",
      isActive: true,
      openingBalance: 0,
      creditLimit: 0,
      termDays: 0,
      cashOnly: false,
      salesmanId: "",
    },
  });
  const { control } = form;

  const onSubmit = (values: CustomerInput) =>
    run(
      () => (customerId ? updateCustomerAction(customerId, values) : createCustomerAction(values)),
      ({ id }) => {
        toast.success(customerId ? t.customerUpdated : t.customerCreated);
        go(`/customers/${id}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-4">
        <ContactFields>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field control={control} name="city" label={t.city}>
              {(field) => (
                <Input placeholder={t.cityPlaceholder} {...field} value={field.value ?? ""} />
              )}
            </Field>
            <Field control={control} name="province" label={t.province}>
              {(field) => (
                <Input placeholder={t.provincePlaceholder} {...field} value={field.value ?? ""} />
              )}
            </Field>
          </div>
        </ContactFields>

        <fieldset className="space-y-4 rounded-md border p-4">
          <legend className="px-1 text-sm font-medium">{t.creditControl}</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field control={control} name="cashOnly" label={t.paymentTerms}>
              {(field) => (
                <OptionSelect
                  ref={field.ref}
                  options={[
                    { id: "credit", label: t.allowCredit },
                    { id: "cash", label: t.cashOnly },
                  ]}
                  value={field.value ? "cash" : "credit"}
                  onValueChange={(id) => field.onChange(id === "cash")}
                />
              )}
            </Field>
            <Field control={control} name="termDays" label={t.termDays} help={t.termDaysHelp}>
              {(field) => (
                <NumberInput
                  ref={field.ref}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              )}
            </Field>
            <Field
              control={control}
              name="creditLimit"
              label={t.creditLimit}
              help={t.creditLimitHelp}
            >
              {(field) => (
                <CurrencyInput
                  ref={field.ref}
                  value={field.value}
                  onValueChange={(v) => field.onChange(v ?? 0)}
                />
              )}
            </Field>
            <Field control={control} name="salesmanId" label={t.salesman}>
              {(field) => (
                <OptionSelect
                  ref={field.ref}
                  options={[{ id: NOBODY, label: t.noSalesman }, ...salesmen]}
                  value={field.value || NOBODY}
                  onValueChange={(id) => field.onChange(id === NOBODY ? "" : id)}
                />
              )}
            </Field>
          </div>
        </fieldset>

        <ContactStatusFields balanceLabel={t.openingReceivable} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : customerId ? dict.common.saveChanges : t.createCustomer}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go(customerId ? `/customers/${customerId}` : "/customers")}
          >
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
