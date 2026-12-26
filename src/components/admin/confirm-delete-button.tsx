"use client";

import { ConfirmButton } from "@/components/admin/confirm-button";
import { useI18n } from "@/components/i18n-provider";
import type { ActionResult } from "@/lib/action-result";

export function ConfirmDeleteButton({
  body,
  ...props
}: {
  action: () => Promise<ActionResult<unknown>>;
  description: string;
  /** When deleting does something other than undoing the document's effects. */
  body?: string;
  redirectTo?: string;
  size?: "sm" | "xs";
}) {
  const t = useI18n().dict.admin;
  return (
    <ConfirmButton
      {...props}
      variant="destructive"
      label={t.delete}
      title={t.confirmDeleteTitle}
      body={body ?? t.confirmDeleteBody}
      done={t.deleted}
    />
  );
}
