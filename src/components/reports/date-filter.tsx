"use client";

import { AddressDate } from "@/components/ui/address-filter";
import { Label } from "@/components/ui/label";

export function DateFilter({
  paramName,
  label,
  defaultValue,
}: {
  paramName: string;
  label: string;
  defaultValue: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <Label htmlFor={paramName} className="text-sm text-muted-foreground">
        {label}
      </Label>
      <AddressDate id={paramName} name={paramName} fallback={defaultValue} className="w-40" />
    </div>
  );
}
