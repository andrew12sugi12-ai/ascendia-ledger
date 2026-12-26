"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/input";

/**
 * A filter that lives in the page's address (`?name=value`). What is typed shows
 * at once; the page follows after a short pause.
 */
export function useAddressFilter(name: string) {
  const router = useRouter();
  const pathname = usePathname();
  const inAddress = useSearchParams().get(name) ?? "";
  const [pending, startTransition] = useTransition();

  const [value, setValue] = useState(inAddress);
  const [sent, setSent] = useState(inAddress);
  const [seen, setSeen] = useState(inAddress);
  if (inAddress !== seen) {
    setSeen(inAddress);
    // Changed by something else: the back button, a link, "clear filters".
    if (inAddress !== sent) {
      setSent(inAddress);
      setValue(inAddress);
    }
  }

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** `wait` in milliseconds, or null to only show the text for now. */
  function change(next: string, wait: number | null) {
    setValue(next);
    clearTimeout(timer.current);
    if (wait === null) return;
    timer.current = setTimeout(() => {
      setSent(next);
      // Read the address now: another filter may have changed it in the meantime.
      const query = new URLSearchParams(window.location.search);
      query.delete("page");
      if (next) query.set(name, next);
      else query.delete(name);
      startTransition(() => router.replace(`${pathname}?${query}`, { scroll: false }));
    }, wait);
  }

  return { value, change, pending };
}

type DateProps = Omit<
  React.ComponentProps<typeof Input>,
  "name" | "type" | "value" | "onChange" | "onBlur"
> & {
  name: string;
  type?: "date" | "month";
  /** What the page uses when the address names no date. */
  fallback?: string;
};

/** A date or month filter in the page's address. */
export function AddressDate({ name, type = "date", fallback = "", ...props }: DateProps) {
  const filter = useAddressFilter(name);
  const [emptied, setEmptied] = useState(false);
  return (
    <Input
      {...props}
      type={type}
      value={filter.value || (emptied ? "" : fallback)}
      onChange={(e) => {
        const next = e.target.value;
        setEmptied(next === "");
        // While a year is being typed it reads 0002, 0020 and 0202.
        filter.change(next, next === "" || next >= "2000" ? 400 : null);
      }}
      onBlur={() => setEmptied(false)}
    />
  );
}
