"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { formatAmount, parseAmount, parsePastedAmount, tidyAmount } from "@/lib/currency";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onValueChange: (value: number | undefined) => void;
};

/**
 * A Rupiah amount: thousands get their dots while you type ("1.250.000"), a comma
 * starts the decimals, and the caller works with a plain number.
 */
export function CurrencyInput({ value, onValueChange, className, onBlur, ...props }: Props) {
  // What was typed, kept for as long as it means the same as `value`. A comma
  // waiting for its decimals ("1.250,") would otherwise disappear.
  const [draft, setDraft] = React.useState("");
  const amount = value || 0;
  const text = (parseAmount(draft) ?? 0) === amount ? draft : formatAmount(amount);

  // Adding a dot moves the text, so put the cursor back behind the same digit.
  const caret = React.useRef<{ input: HTMLInputElement; after: number } | null>(null);
  React.useLayoutEffect(() => {
    if (!caret.current) return;
    const { input, after } = caret.current;
    caret.current = null;
    let at = input.value.length;
    for (let left = after; left > 0 && at > 0; at--) if (input.value[at - 1] !== ".") left--;
    input.setSelectionRange(at, at);
  });

  return (
    <Input
      placeholder="0"
      {...props}
      type="text"
      inputMode="decimal"
      className={cn("text-right tabular-nums", className)}
      value={text}
      onChange={(e) => {
        const input = e.target;
        const behind = input.value.slice(input.selectionStart ?? input.value.length);
        caret.current = { input, after: behind.replace(/\./g, "").length };
        const typed = tidyAmount(input.value);
        setDraft(typed);
        onValueChange(parseAmount(typed));
      }}
      onPaste={(e) => {
        const pasted = e.clipboardData.getData("text");
        const amount = /[.,]/.test(pasted) ? parsePastedAmount(pasted) : undefined;
        if (amount === undefined) return; // plain digits: paste them as usual
        e.preventDefault();
        setDraft(formatAmount(amount));
        onValueChange(amount);
      }}
      onBlur={(e) => {
        setDraft("");
        onBlur?.(e);
      }}
    />
  );
}
