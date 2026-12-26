"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { signIn } from "next-auth/react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

const loginSchema = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address")),
  password: z.string().min(1, "Enter your password."),
  token: z.string(),
});
type LoginInput = z.infer<typeof loginSchema>;

/** Where to go after signing in: a page of this app, never another website. */
function pageAfter(callbackUrl: string | null) {
  return callbackUrl && /^\/(?![/\\])/.test(callbackUrl) ? callbackUrl : "/dashboard";
}

export function LoginForm() {
  const router = useRouter();
  const { dict } = useI18n();
  const searchParams = useSearchParams();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "", token: "" },
  });

  async function onSubmit(values: LoginInput) {
    setError("");
    setBusy(true);
    // It throws when the server can't be reached.
    const result = await signIn("credentials", { ...values, redirect: false }).catch(() => null);
    if (result && !result.error) {
      // Stay busy: the next page is on its way.
      router.push(pageAfter(searchParams.get("callbackUrl")));
      router.refresh();
      return;
    }
    setError(result ? dict.login.invalidCredentials : dict.common.somethingWentWrong);
    setBusy(false);
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <Field control={form.control} name="email" label={dict.common.email}>
              {(field) => (
                <Input
                  type="email"
                  autoComplete="username"
                  placeholder={dict.login.emailPlaceholder}
                  {...field}
                />
              )}
            </Field>
            <Field control={form.control} name="password" label={dict.login.password}>
              {(field) => <Input type="password" autoComplete="current-password" {...field} />}
            </Field>
            <Field
              control={form.control}
              name="token"
              label={dict.login.twoFactorCode}
              help={dict.login.twoFactorHint}
            >
              {(field) => (
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  className="tracking-widest tabular-nums"
                  {...field}
                />
              )}
            </Field>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? dict.login.signingIn : dict.login.signIn}
            </Button>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
}
