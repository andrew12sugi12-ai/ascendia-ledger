"use client";

import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { buttonVariants } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { UPLOAD_TYPES, uploadProblem, type UploadProblem } from "@/lib/upload-rules";
import { cn } from "@/lib/utils";

/** Pick a file and send it straight away: a photo or PDF, unless told otherwise. */
export function UploadButton<T>({
  label,
  record,
  action,
  onDone,
  types = UPLOAD_TYPES,
  check = uploadProblem,
  hint,
  size = "xs",
}: {
  label: string;
  /** The form field that names what the file belongs to, and its id. */
  record: [field: string, id: string];
  action: (form: FormData) => Promise<ActionResult<T>>;
  onDone: (data: T) => void;
  types?: string[];
  check?: (file: File) => UploadProblem | null;
  hint?: string;
  size?: "xs" | "sm" | "default";
}) {
  const { dict, locale } = useI18n();
  const { run, busy } = useAction();
  const Icon = busy ? Loader2 : Upload;

  async function send(picked: File | undefined) {
    if (!picked) return;
    const file = await shrinkPhoto(picked);
    const problem = check(file);
    if (problem) {
      toast.error(problem[locale === "id" ? 1 : 0]);
      return;
    }
    const form = new FormData();
    form.set(...record);
    form.set("file", file);
    run(() => action(form), onDone);
  }

  return (
    <label
      title={hint ?? dict.payments.proofHint}
      className={cn(
        buttonVariants({ variant: size === "default" ? "default" : "outline", size }),
        "focus-within:ring-3 focus-within:ring-ring/50",
        busy ? "cursor-wait opacity-50" : "cursor-pointer"
      )}
    >
      <input
        type="file"
        accept={types.join()}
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
