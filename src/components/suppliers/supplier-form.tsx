"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { ContactFields, ContactStatusFields } from "@/components/contacts/contact-fields";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Field, Form } from "@/components/ui/form";
import { NumberInput } from "@/components/ui/number-input";
import { useAction } from "@/components/use-action";
import { supplierSchema, type SupplierInput } from "@/lib/validation/supplier";
import { createSupplierAction, updateSupplierAction } from "@/server/actions/suppliers.actions";

export function SupplierForm({
  supplierId,
  defaultValues,
}: {
  supplierId?: string;
  defaultValues?: SupplierInput;
}) {
  const { dict } = useI18n();
  const t = dict.contacts;
  const { run, go, busy } = useAction();
  const form = useForm<SupplierInput>({
    resolver: zodResolver(supplierSchema),
    defaultValues: defaultValues ?? {
      name: "",
      contactName: "",
      phone: "",
      email: "",
      address: "",
      npwp: "",
      isActive: true,
      openingBalance: 0,
    },
  });

  const onSubmit = (values: SupplierInput) =>
    run(
      () => (supplierId ? updateSupplierAction(supplierId, values) : createSupplierAction(values)),
      ({ id }) => {
        toast.success(supplierId ? t.supplierUpdated : t.supplierCreated);
        go(`/suppliers/${id}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-4">
        <ContactFields>
          <Field control={form.control} name="leadDays" label={t.leadDays} help={t.leadDaysHelp}>
            {(field) => (
              <NumberInput
                ref={field.ref}
                placeholder={dict.common.optional}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        </ContactFields>
        <ContactStatusFields balanceLabel={t.openingPayable} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : supplierId ? dict.common.saveChanges : t.createSupplier}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go(supplierId ? `/suppliers/${supplierId}` : "/suppliers")}
          >
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
