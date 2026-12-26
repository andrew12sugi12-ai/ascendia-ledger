"use client";

import type * as React from "react";
import { useI18n } from "@/components/i18n-provider";
import { OptionSelect } from "@/components/ui/option-select";

type Props = Omit<
  React.ComponentProps<typeof OptionSelect>,
  "options" | "value" | "onValueChange"
> & {
  value: boolean;
  onValueChange: (active: boolean) => void;
};

/** Active or inactive: something that is no longer used, but has a history. */
export function ActiveSelect({ value, onValueChange, ...props }: Props) {
  const { dict } = useI18n();
  return (
    <OptionSelect
      {...props}
      options={[
        { id: "yes", label: dict.common.active },
        { id: "no", label: dict.common.inactive },
      ]}
      value={value ? "yes" : "no"}
      onValueChange={(id) => onValueChange(id === "yes")}
    />
  );
}
