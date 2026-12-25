"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendWhatsAppTestAction } from "@/server/actions/communication.actions";

// Admin-only "Test WhatsApp" card: confirms the active provider's connection by
// sending a test message. Shows which provider is active and the configured
// sender (so a wrong value is obvious), and surfaces the provider's real error
// when a send fails. The Meta-only phone-number-ID override is hidden on Twilio.
export function WhatsAppTest({
  apiConfigured,
  provider,
  configuredSender,
}: {
  apiConfigured: boolean;
  provider: "meta" | "twilio" | "gupshup";
  configuredSender: string | null;
}) {
  const { dict } = useI18n();
  const t = dict.communication;
  const [phone, setPhone] = useState("");
  const [phoneId, setPhoneId] = useState("");
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  async function send() {
    const to = phone.trim();
    if (!to) return;
    setSending(true);
    setLastError(null);
    try {
      const res = await sendWhatsAppTestAction(to, phoneId.trim() || undefined);
      if (res.ok) {
        toast.success(t.testSent);
      } else if (res.reason === "not_configured") {
        toast.error(t.testNotConfigured);
        setLastError(t.testNotConfigured);
      } else if (res.reason === "no_phone") {
        toast.error(t.noPhone);
      } else if (res.reason === "not_authorized") {
        toast.error(dict.common.somethingWentWrong);
      } else {
        const msg = res.message ?? t.sendFailed;
        toast.error(msg);
        setLastError(msg);
      }
    } catch {
      toast.error(t.sendFailed);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">{t.testTitle}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{t.testHelp}</p>

      <p className="mt-2 text-xs text-muted-foreground">
        {t.testProvider}: <span className="font-mono uppercase">{provider}</span>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        {t.testConfiguredId}:{" "}
        <span className="font-mono">{configuredSender || t.testNone}</span>
      </p>
      {!apiConfigured && (
        <p className="mt-1 text-xs font-medium text-amber-600">{t.testNotConfigured}</p>
      )}

      <div className="mt-3 grid gap-2 sm:max-w-md">
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={t.testPhonePlaceholder}
          inputMode="numeric"
        />
        {provider === "meta" && (
          <Input
            value={phoneId}
            onChange={(e) => setPhoneId(e.target.value)}
            placeholder={t.testPhoneIdPlaceholder}
            inputMode="numeric"
          />
        )}
        <Button onClick={send} disabled={sending || !phone.trim()} className="justify-self-start">
          {sending ? dict.common.loading : t.testSend}
        </Button>
      </div>

      {lastError && (
        <p className="mt-2 break-words text-xs text-destructive">{lastError}</p>
      )}
    </div>
  );
}
