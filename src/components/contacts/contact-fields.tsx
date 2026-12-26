"use client";

import { useFormContext } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import { ActiveSelect } from "@/components/ui/active-select";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Field } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { SupplierInput } from "@/lib/validation/supplier";

/** The fields a customer and a supplier have in common: how to reach them. */
export function ContactFields({ children }: { children?: React.ReactNode }) {
  const { dict } = useI18n();
  const { control } = useFormContext<SupplierInput>();
  const text = (name: "contactName" | "phone" | "email" | "address", label: string) => (
    <Field control={control} name={name} label={label}>
      {(field) => (
        <Input
          type={name === "email" ? "email" : name === "phone" ? "tel" : "text"}
          placeholder={dict.common.optional}
          autoComplete="off"
          {...field}
          value={field.value ?? ""}
        />
      )}
    </Field>
  );
  return (
    <>
      <Field control={control} name="name" label={dict.common.name}>
        {(field) => <Input autoComplete="off" {...field} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("contactName", dict.common.contactName)}
        {text("phone", dict.common.phone)}
        {text("email", dict.common.email)}
        <Field control={control} name="npwp" label={dict.contacts.npwp} help={dict.contacts.npwpHelp}>
          {(field) => (
            <Input inputMode="numeric" autoComplete="off" {...field} value={field.value ?? ""} />
          )}
        </Field>
      </div>
      {text("address", dict.common.address)}
      {children}
    </>
  );
}

/** What was owed before this app was used, and whether the contact is still in use. */
export function ContactStatusFields({ balanceLabel }: { balanceLabel: string }) {
  const { dict } = useI18n();
  const { control } = useFormContext<SupplierInput>();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field
        control={control}
        name="openingBalance"
        label={balanceLabel}
        help={dict.contacts.openingBalanceHelp}
      >
        {(field) => (
          <CurrencyInput
            ref={field.ref}
            value={field.value}
            onValueChange={(v) => field.onChange(v ?? 0)}
          />
        )}
      </Field>
      <Field control={control} name="isActive" label={dict.common.status}>
        {(field) => (
          <ActiveSelect ref={field.ref} value={field.value} onValueChange={field.onChange} />
        )}
      </Field>
    </div>
  );
}
