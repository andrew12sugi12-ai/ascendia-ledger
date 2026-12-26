"use client";

import { useI18n } from "@/components/i18n-provider";
import { AddressDate } from "@/components/ui/address-filter";

/** `defaultValue` is the month shown when none was picked, as YYYY-MM. */
export function MonthFilter({ defaultValue }: { defaultValue: string }) {
  const { dict } = useI18n();
  return (
    <AddressDate
      name="month"
      type="month"
      fallback={defaultValue}
      aria-label={dict.common.month}
      className="w-44"
    />
  );
}
