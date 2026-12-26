"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/components/use-action";
import { sendWhatsAppTestAction } from "@/server/actions/communication.actions";

/**
 * For the admin: sends a test message, to see whether WhatsApp is connected. It
 * names the provider and the sender in use, so that a wrong setting stands out,
 * and leaves the provider's own words for an error on the screen.
 */
export function WhatsAppTest({
  apiConfigured,
  provider,
  configuredSender,
}: {
  apiConfigured: boolean;
  provider: "meta" | "twilio" | "gupshup";
  configuredSender: string | null;
}) {
  const t = useI18n().dict.communication;
  const { run, busy } = useAction();
  const [phone, setPhone] = useState("");
  const [phoneId, setPhoneId] = useState("");
  const [error, setError] = useState("");

  return (
    <details className="rounded-lg border bg-card p-4">
      <summary className="cursor-pointer text-sm font-medium">{t.testTitle}</summary>
      <div className="mt-3 max-w-2xl space-y-3 text-xs text-muted-foreground">
        <p>{t.testHelp}</p>
        <p>
          {t.testProvider}: <span className="font-mono uppercase">{provider}</span>
          <br />
          {t.testConfiguredId}:{" "}
          <span className="font-mono">{configuredSender || t.testNone}</span>
        </p>
        {!apiConfigured && <p className="font-medium text-warning">{t.testNotConfigured}</p>}
        <form
          className="grid max-w-md gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setError("");
            run(
              () => sendWhatsAppTestAction(phone, phoneId || undefined),
              () => toast.success(t.testSent),
              (reason) => setError(reason.message)
            );
          }}
        >
          <Input
            type="tel"
            aria-label={t.testPhonePlaceholder}
            placeholder={t.testPhonePlaceholder}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
          {provider === "meta" && (
            <Input
              inputMode="numeric"
              aria-label={t.testPhoneIdPlaceholder}
              placeholder={t.testPhoneIdPlaceholder}
              value={phoneId}
              onChange={(e) => setPhoneId(e.target.value)}
            />
          )}
          <Button type="submit" disabled={busy || !phone.trim()} className="justify-self-start">
            {t.testSend}
          </Button>
        </form>
        {error && <p className="wrap-anywhere text-destructive">{error}</p>}
      </div>
    </details>
  );
}
