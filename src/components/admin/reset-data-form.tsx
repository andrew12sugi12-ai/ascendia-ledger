"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { resetDataAction } from "@/server/actions/admin.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResetDataForm() {
  const router = useRouter();
  const { dict } = useI18n();
  const [confirmation, setConfirmation] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canSubmit =
    confirmation === "RESET" &&
    email.trim().length > 0 &&
    password.length > 0 &&
    !isSubmitting;

  async function onReset() {
    setIsSubmitting(true);
    try {
      await resetDataAction({
        confirmation: confirmation as "RESET",
        email: email.trim(),
        password,
        token,
      });
      toast.success(dict.reset.done);
      setConfirmation("");
      setEmail("");
      setPassword("");
      setToken("");
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : dict.common.somethingWentWrong);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="max-w-lg space-y-4 rounded-md border border-destructive/40 p-6">
      <p className="text-sm">{dict.reset.warning}</p>
      <ul className="ml-4 list-disc space-y-1 text-sm text-muted-foreground">
        <li>{dict.reset.wipes}</li>
        <li>{dict.reset.keeps}</li>
      </ul>

      <div className="space-y-2">
        <Label>{dict.reset.typeToConfirm}</Label>
        <Input
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          placeholder="RESET"
        />
      </div>

      <div className="space-y-3 rounded-md border border-destructive/30 bg-destructive/5 p-4">
        <div className="space-y-1">
          <p className="text-sm font-medium">{dict.reset.confirmIdentity}</p>
          <p className="text-xs text-muted-foreground">{dict.reset.confirmIdentityHelp}</p>
        </div>
        <div className="space-y-2">
          <Label>{dict.reset.email}</Label>
          <Input
            type="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{dict.reset.password}</Label>
          <Input
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-2">
          <Label>{dict.reset.authCode}</Label>
          <Input
            inputMode="numeric"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={dict.reset.authCodePlaceholder}
          />
        </div>
      </div>

      <Button variant="destructive" onClick={onReset} disabled={!canSubmit}>
        {isSubmitting ? dict.common.saving : dict.reset.button}
      </Button>
    </div>
  );
}
