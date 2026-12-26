"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useAction } from "@/components/use-action";
import { myCustomerSchema, type MyCustomerInput } from "@/lib/validation/customer";
import { createMyCustomerAction } from "@/server/actions/customers.actions";

const LIST = "/salesman/customers";

/** A salesman adds a toko that is theirs to look after. */
export function MyCustomerForm() {
  const { dict } = useI18n();
  const t = dict.myToko;
  const { run, go, busy } = useAction();
  const form = useForm<MyCustomerInput>({
    resolver: zodResolver(myCustomerSchema),
    defaultValues: { name: "", contactName: "", phone: "", address: "", province: "", city: "" },
  });

  const text = (
    name: keyof MyCustomerInput,
    label: string,
    placeholder: string = dict.common.optional
  ) => (
    <Field control={form.control} name={name} label={label}>
      {(field) => (
        <Input
          type={name === "phone" ? "tel" : "text"}
          placeholder={placeholder}
          autoComplete="off"
          {...field}
        />
      )}
    </Field>
  );

  return (
    <Form {...form}>
      <form
        noValidate
        className="max-w-lg space-y-4"
        onSubmit={form.handleSubmit((values) =>
          run(
            () => createMyCustomerAction(values),
            () => {
              toast.success(t.created);
              go(LIST);
            }
          )
        )}
      >
        {text("name", dict.common.name, t.namePlaceholder)}
        {text("contactName", dict.common.contactName)}
        {text("phone", dict.common.phone)}
        {text("address", dict.common.address)}
        <div className="grid gap-4 sm:grid-cols-2">
          {text("city", dict.contacts.city, dict.contacts.cityPlaceholder)}
          {text("province", dict.contacts.province, dict.contacts.provincePlaceholder)}
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.create}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
