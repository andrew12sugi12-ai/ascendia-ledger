"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { fill } from "@/lib/i18n/fill";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useI18n().dict.errorPage;
  // The only clue the server log can be searched for.
  const code = error instanceof Error && "digest" in error ? String(error.digest) : "";

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <p className="max-w-md text-muted-foreground">{t.body}</p>
      <Button onClick={() => retry()}>{t.retry}</Button>
      {code && <p className="text-xs text-muted-foreground">{fill(t.code, { code })}</p>}
    </div>
  );
}
