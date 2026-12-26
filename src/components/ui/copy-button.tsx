"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";

export function CopyButton({ text, label, done }: { text: string; label: string; done: string }) {
  const { dict } = useI18n();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() =>
        // Without a secure connection the browser offers no clipboard at all.
        Promise.resolve()
          .then(() => navigator.clipboard.writeText(text))
          .then(
            () => toast.success(done),
            () => toast.error(dict.common.somethingWentWrong)
          )
      }
    >
      <Copy />
      {label}
    </Button>
  );
}
