"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { formatNumber, parseNumber, tidyNumber } from "@/lib/currency";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "onChange"> & {
  value: number | null | undefined;
  onValueChange: (value: number | undefined) => void;
};

/**
 * A number that is not money: a quantity, a percentage, a year. It is a text field
 * because a browser's own number field drops the comma of "2,5" unless the browser
 * itself is set to Indonesian, and changes the number when the page is scrolled.
 */
export function NumberInput({ value, onValueChange, className, onBlur, ...props }: Props) {
  // What was typed, kept for as long as it means the same as `value`.
  const [draft, setDraft] = React.useState("");
  const number = value ?? undefined;
  const text =
    parseNumber(draft) === number ? draft : number === undefined ? "" : formatNumber(number);

  return (
    <Input
      autoComplete="off"
      {...props}
      type="text"
      inputMode="decimal"
      className={cn("text-right tabular-nums", className)}
      value={text}
      onChange={(e) => {
        const typed = tidyNumber(e.target.value);
        setDraft(typed);
        onValueChange(parseNumber(typed));
      }}
      onBlur={(e) => {
        setDraft("");
        onBlur?.(e);
      }}
    />
  );
}
