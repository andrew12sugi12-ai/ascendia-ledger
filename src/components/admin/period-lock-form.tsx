"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/components/use-action";
import { setPeriodLockAction } from "@/server/actions/admin.actions";

/** `lockedDay` is the last closed day (YYYY-MM-DD), or null when the books are open. */
export function PeriodLockForm({ lockedDay }: { lockedDay: string | null }) {
  const t = useI18n().dict.admin;
  const { run, busy } = useAction();
  const [day, setDay] = useState(lockedDay ?? "");
  const id = useId();

  const lock = (through: string | null) =>
    run(
      () => setPeriodLockAction(through),
      () => {
        setDay(through ?? "");
        toast.success(t.lockUpdated);
      }
    );

  return (
    <form
      className="max-w-md space-y-4 rounded-md border p-4 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        lock(day);
      }}
    >
      <div className="space-y-2">
        <Label htmlFor={id}>{t.lockThrough}</Label>
        <Input id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <p className="text-xs text-muted-foreground">{t.lockHelp}</p>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !day}>
          {t.lock}
        </Button>
        {lockedDay && (
          <Button type="button" variant="outline" onClick={() => lock(null)} disabled={busy}>
            {t.unlock}
          </Button>
        )}
      </div>
    </form>
  );
}
