"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange"> & {
  value: Date | null | undefined;
  onValueChange: (value: Date | undefined) => void;
};

/**
 * A date field that can be cleared and half-typed. While it is empty the form
 * holds `undefined`, so validation can ask for a date instead of the page
 * failing on an impossible one.
 */
export function DateInput({ value, onValueChange, ...props }: Props) {
  const valid = value instanceof Date && !Number.isNaN(value.getTime());
  return (
    <Input
      {...props}
      type="date"
      value={valid ? value.toISOString().slice(0, 10) : ""}
      onChange={(e) => {
        const next = e.target.value ? new Date(e.target.value) : undefined;
        onValueChange(next && !Number.isNaN(next.getTime()) ? next : undefined);
      }}
    />
  );
}
