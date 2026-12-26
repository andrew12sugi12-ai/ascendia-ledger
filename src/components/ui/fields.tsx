"use client";

import type { Control, FieldPath, FieldValues } from "react-hook-form";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import { Field } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { Textarea } from "@/components/ui/textarea";

// The usual kinds of field, for forms that have several of them. A field with
// more to it uses `Field` directly.

type Props<T extends FieldValues> = {
  control: Control<T>;
  name: FieldPath<T>;
  label: string;
  help?: string;
  className?: string;
};

export function TextField<T extends FieldValues>({
  placeholder,
  type = "text",
  ...field
}: Props<T> & { placeholder?: string; type?: "text" | "email" | "password" }) {
  return (
    <Field {...field}>
      {({ value, ...input }) => (
        <Input
          type={type}
          autoComplete={type === "password" ? "new-password" : "off"}
          placeholder={placeholder}
          {...input}
          value={value ?? ""}
        />
      )}
    </Field>
  );
}

export function NoteField<T extends FieldValues>(field: Props<T>) {
  return (
    <Field {...field}>
      {({ value, ...input }) => <Textarea rows={2} {...input} value={value ?? ""} />}
    </Field>
  );
}

/** An amount in Rupiah. Empty means zero. */
export function MoneyField<T extends FieldValues>(field: Props<T>) {
  return (
    <Field {...field}>
      {({ value, onChange, ref }) => (
        <CurrencyInput ref={ref} value={value} onValueChange={(v) => onChange(v ?? 0)} />
      )}
    </Field>
  );
}

/** A whole number: months, days, a year. */
export function CountField<T extends FieldValues>(field: Props<T>) {
  return (
    <Field {...field}>
      {({ value, onChange, ref }) => (
        <NumberInput ref={ref} value={value} onValueChange={onChange} />
      )}
    </Field>
  );
}

/** Shown in percent, kept as a fraction: 12,5% is 0.125. */
export function PercentField<T extends FieldValues>(field: Props<T>) {
  return (
    <Field {...field}>
      {({ value, onChange, ref }) => (
        <NumberInput
          ref={ref}
          value={value === undefined ? undefined : Math.round(value * 1e6) / 1e4}
          onValueChange={(v) => onChange(v === undefined ? undefined : v / 100)}
        />
      )}
    </Field>
  );
}

export function DateField<T extends FieldValues>(field: Props<T>) {
  return (
    <Field {...field}>
      {({ value, onChange, ref }) => (
        <DateInput ref={ref} value={value} onValueChange={onChange} />
      )}
    </Field>
  );
}

export function SelectField<T extends FieldValues>({
  options,
  ...field
}: Props<T> & { options: readonly Option[] }) {
  return (
    <Field {...field}>
      {({ value, onChange, ref }) => (
        <OptionSelect ref={ref} placeholder="—" options={options} value={value} onValueChange={onChange} />
      )}
    </Field>
  );
}
