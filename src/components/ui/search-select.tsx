"use client";

import * as React from "react";
import { Combobox } from "@base-ui/react/combobox";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { inputClass } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type SearchOption = {
  id: string;
  label: string;
  /** Shown beside the label in the list, for example what is in stock. */
  hint?: string;
};

type Props = Omit<React.ComponentProps<"input">, "value" | "onChange"> & {
  options: SearchOption[];
  /** The id of the chosen option, "" for none. */
  value: string | null | undefined;
  onValueChange: (id: string) => void;
};

/** Every word typed must be in the label, in any order: "trail 26" finds "ELV-26 Elevate Trail". */
function matches(option: SearchOption, typed: string) {
  const label = option.label.toLowerCase();
  return typed
    .toLowerCase()
    .split(/\s+/)
    .every((word) => label.includes(word));
}

/** A list to choose from that can be searched by typing. For long lists: customers, products, accounts. */
export function SearchSelect({ options, value, onValueChange, className, ...input }: Props) {
  const { dict } = useI18n();
  const chosen = options.find((o) => o.id === value) ?? null;
  return (
    <Combobox.Root
      items={options}
      value={chosen}
      onValueChange={(option) => onValueChange(option?.id ?? "")}
      isItemEqualToValue={(a, b) => a.id === b.id}
      itemToStringLabel={(o) => o.label}
      filter={matches}
      autoHighlight
      disabled={input.disabled}
    >
      <Combobox.InputGroup className={cn("relative w-full min-w-0", className)}>
        <Combobox.Input
          {...input}
          // What is typed next replaces the choice instead of landing in the middle of its name.
          onClick={(e) => {
            if (e.currentTarget.value === chosen?.label) e.currentTarget.select();
          }}
          autoComplete="off"
          className={cn(inputClass, "truncate pr-8")}
        />
        <Combobox.Trigger
          tabIndex={-1}
          aria-label={dict.common.showList}
          className="absolute inset-y-0 right-0 flex w-8 items-center justify-center text-muted-foreground"
        >
          <ChevronDownIcon className="size-4" />
        </Combobox.Trigger>
      </Combobox.InputGroup>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} align="start" className="isolate z-50 outline-none">
          <Combobox.Popup className="w-(--anchor-width) max-w-(--available-width) min-w-64 rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10">
            <Combobox.Empty>
              <div className="px-2.5 py-2 text-sm text-muted-foreground">{dict.common.noMatch}</div>
            </Combobox.Empty>
            <Combobox.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain p-1 outline-none data-empty:p-0">
              {(option: SearchOption) => (
                <Combobox.Item
                  key={option.id}
                  value={option}
                  className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                >
                  <span className="min-w-0 flex-1">{option.label}</span>
                  {option.hint && (
                    <span className="shrink-0 text-xs text-muted-foreground">{option.hint}</span>
                  )}
                  <span className="flex size-4 shrink-0 items-center">
                    <Combobox.ItemIndicator>
                      <CheckIcon className="size-4" />
                    </Combobox.ItemIndicator>
                  </span>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
