"use client";

import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { buttonVariants } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import { UPLOAD_TYPES, uploadProblem } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";

/** Pick a photo or PDF and send it straight away. */
export function UploadButton({
  label,
  done,
  record,
  action,
}: {
  label: string;
  /** The message once it is sent. */
  done: string;
  /** The form field that names what the file belongs to, and its id. */
  record: [field: string, id: string];
  action: (form: FormData) => Promise<ActionResult<unknown>>;
}) {
  const { dict, locale } = useI18n();
  const { run, busy } = useAction();
  const Icon = busy ? Loader2 : Upload;

  function send(file: File | undefined) {
    if (!file) return;
    const problem = uploadProblem(file);
    if (problem) {
      toast.error(problem[locale === "id" ? 1 : 0]);
      return;
    }
    const form = new FormData();
    form.set(...record);
    form.set("file", file);
    run(
      () => action(form),
      () => toast.success(done)
    );
  }

  return (
    <label
      title={dict.payments.proofHint}
      className={cn(
        buttonVariants({ variant: "outline", size: "xs" }),
        "focus-within:ring-3 focus-within:ring-ring/50",
        busy ? "cursor-wait opacity-50" : "cursor-pointer"
      )}
    >
      <input
        type="file"
        accept={UPLOAD_TYPES.join()}
        className="sr-only"
        disabled={busy}
        onChange={(e) => {
          send(e.target.files?.[0]);
          e.target.value = ""; // the same file can be picked again
        }}
      />
      <Icon className={busy ? "animate-spin" : undefined} />
      {label}
    </label>
  );
}
