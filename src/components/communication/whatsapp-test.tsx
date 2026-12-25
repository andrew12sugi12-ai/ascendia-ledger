"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendWhatsAppTestAction } from "@/server/actions/communication.actions";

// Admin-only "Test WhatsApp" card: sends the approved hello_world template to a
// number to confirm the Cloud API connection. Shows Meta's real error when it
// fails, so setup problems are self-explanatory.
export function WhatsAppTest({ apiConfigured }: { apiConfigured: boolean }) {
  const { dict } = useI18n();
  const t = dict.communication;
  const [phone, setPhone] = useState("");
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);

  async function send() {
    const to = phone.trim();
    if (!to) return;
    setSending(true);
    setLastError(null);
    try {
      const res = await sendWhatsAppTestAction(to);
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
        // Surface Meta's actual error so setup issues are debuggable.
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
      {!apiConfigured && (
        <p className="mt-2 text-xs font-medium text-amber-600">{t.testNotConfigured}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder={t.testPhonePlaceholder}
          inputMode="numeric"
          className="max-w-xs"
        />
        <Button onClick={send} disabled={sending || !phone.trim()}>
          {sending ? dict.common.loading : t.testSend}
        </Button>
      </div>
      {lastError && (
        <p className="mt-2 break-words text-xs text-destructive">{lastError}</p>
      )}
    </div>
  );
}
