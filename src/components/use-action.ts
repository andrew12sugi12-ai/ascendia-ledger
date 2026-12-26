"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ActionError, errorText, unwrap, type ActionResult } from "@/lib/action-result";

/**
 * Runs a server action for a button or a form. When it fails, the reason is shown
 * and `onDone` is skipped; `onRefused` is for a screen that has more to do with it.
 *
 * `busy` stays true until the page opened with `go` is on the screen. Without
 * that, a second click while the next page loads would save everything twice.
 */
export function useAction() {
  const router = useRouter();
  const { dict } = useI18n();
  const [running, setRunning] = useState(false);
  const [leaving, startLeaving] = useTransition();

  async function run<T>(
    action: () => Promise<ActionResult<T>>,
    onDone?: (data: T) => void,
    onRefused?: (reason: ActionError) => void
  ) {
    setRunning(true);
    try {
      onDone?.(unwrap(await action()));
    } catch (err) {
      toast.error(errorText(err, dict.common.somethingWentWrong));
      if (err instanceof ActionError) onRefused?.(err);
    } finally {
      setRunning(false);
    }
  }

  const go = (href: string) => startLeaving(() => router.push(href));

  return { run, go, busy: running || leaving };
}
