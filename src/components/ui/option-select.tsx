"use client";

import * as React from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type Option<T extends string = string> = { id: T; label: string };

type Props<T extends string> = Omit<
  React.ComponentProps<typeof SelectTrigger>,
  "value" | "onChange" | "children"
> & {
  options: readonly Option<T>[];
  value: T | "" | null | undefined;
  onValueChange: (id: T) => void;
  placeholder?: string;
};

/** A short list to choose from. Use `SearchSelect` when it grows long. */
export function OptionSelect<T extends string>({
  options,
  value,
  onValueChange,
  placeholder,
  className,
  ...trigger
}: Props<T>) {
  return (
    <Select
      items={options.map((o) => ({ value: o.id, label: o.label }))}
      value={value || null}
      onValueChange={(id) => id && onValueChange(id as T)}
      disabled={trigger.disabled}
    >
      <SelectTrigger {...trigger} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.id} value={o.id}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
