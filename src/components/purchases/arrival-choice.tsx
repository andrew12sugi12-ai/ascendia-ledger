"use client";

import { useId } from "react";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

/** The first question on a new purchase: are the goods here, or still to come? */
export function ArrivalChoice({
  arrived,
  onSwitch,
}: {
  arrived: boolean;
  onSwitch: () => void;
}) {
  const t = useI18n().dict.po;
  const name = useId();
  const choices = [
    { here: true, label: t.choiceArrived, help: t.choiceArrivedHelp },
    { here: false, label: t.choiceWaiting, help: t.choiceWaitingHelp },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-medium">{t.choice}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {choices.map(({ here, label, help }) => (
          <label
            key={label}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              here === arrived ? "border-primary bg-primary/5" : "hover:bg-muted/50"
            )}
          >
            <input
              type="radio"
              name={name}
              className="mt-0.5 size-4 shrink-0 accent-primary outline-none"
              checked={here === arrived}
              onChange={onSwitch}
            />
            <span className="text-sm">
              <span className="block font-medium">{label}</span>
              <span className="block text-muted-foreground">{help}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
