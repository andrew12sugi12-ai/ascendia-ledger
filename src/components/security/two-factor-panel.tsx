"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { ShieldAlert, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAction } from "@/components/use-action";
import type { ActionResult } from "@/lib/action-result";
import {
  confirmTwoFactorAction,
  disableTwoFactorAction,
  startTwoFactorAction,
} from "@/server/actions/twofactor.actions";

export function TwoFactorPanel({ enabled }: { enabled: boolean }) {
  const t = useI18n().dict.security;
  const { run, busy } = useAction();
  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string }>();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {enabled ? (
            <ShieldCheck className="size-5 text-success" />
          ) : (
            <ShieldAlert className="size-5 text-warning" />
          )}
          {t.twoFactor}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{enabled ? t.statusOn : t.statusOff}</p>
        {enabled ? (
          <CodeForm
            key="off"
            label={t.enterCodeDisable}
            button={t.disable}
            destructive
            action={disableTwoFactorAction}
            onDone={() => {
              setSetup(undefined);
              toast.success(t.disabledToast);
            }}
          />
        ) : setup ? (
          <>
            <p className="border-t pt-4 text-sm">{t.scan}</p>
            <Image
              src={setup.qrDataUrl}
              alt="2FA QR code"
              width={180}
              height={180}
              unoptimized
              className="rounded-md border bg-white p-2"
            />
            <p className="text-sm text-muted-foreground">
              {t.cantScan}{" "}
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground wrap-anywhere">
                {setup.secret}
              </code>
            </p>
            <CodeForm
              key="on"
              label={t.enterCode}
              button={t.confirm}
              action={confirmTwoFactorAction}
              onDone={() => toast.success(t.enabledToast)}
            />
          </>
        ) : (
          <Button disabled={busy} onClick={() => run(startTwoFactorAction, setSetup)}>
            {t.setUp}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function CodeForm({
  label,
  button,
  destructive = false,
  action,
  onDone,
}: {
  label: string;
  button: string;
  destructive?: boolean;
  action: (code: string) => Promise<ActionResult>;
  onDone: () => void;
}) {
  const t = useI18n().dict.security;
  const { run, busy } = useAction();
  const [code, setCode] = useState("");
  const id = useId();
  return (
    <form
      className="space-y-2 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => action(code), onDone);
      }}
    >
      <Label htmlFor={id}>{label}</Label>
      <div className="flex flex-wrap gap-2">
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder={t.codePlaceholder}
          className="w-40 tracking-widest tabular-nums"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <Button
          type="submit"
          variant={destructive ? "destructive" : "default"}
          disabled={busy || code.trim().length < 6}
        >
          {button}
        </Button>
      </div>
    </form>
  );
}
