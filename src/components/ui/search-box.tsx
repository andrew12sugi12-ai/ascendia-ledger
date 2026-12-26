"use client";

import { Loader2, Search } from "lucide-react";
import { useAddressFilter } from "@/components/ui/address-filter";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Searches the list on this page while you type. The words are `?q=` in its address. */
export function SearchBox({ placeholder, className }: { placeholder: string; className?: string }) {
  const { value, change, pending } = useAddressFilter("q");
  const Icon = pending ? Loader2 : Search;
  return (
    <form
      role="search"
      className={cn("relative w-full sm:w-72", className)}
      onSubmit={(e) => {
        e.preventDefault();
        change(value, 0);
      }}
    >
      <Icon
        className={cn(
          "absolute top-2 left-2.5 size-4 text-muted-foreground",
          pending && "animate-spin"
        )}
      />
      <Input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        className="pl-8"
        value={value}
        onChange={(e) => change(e.target.value, 350)}
      />
    </form>
  );
}
