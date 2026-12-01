"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Input } from "@/components/ui/input";

export function StockSearch({
  placeholder,
  defaultValue,
}: {
  placeholder: string;
  defaultValue: string;
}) {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const [, startTransition] = useTransition();

  function onChange(next: string) {
    setValue(next);
    startTransition(() => {
      const query = next.trim() ? `?q=${encodeURIComponent(next.trim())}` : "";
      router.replace(`/warehouse/stock${query}`);
    });
  }

  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="max-w-sm"
    />
  );
}
