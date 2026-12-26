"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/fields";
import { Form } from "@/components/ui/form";
import { useAction } from "@/components/use-action";
import { resetDataSchema, type ResetDataInput } from "@/lib/validation/admin";
import { resetDataAction } from "@/server/actions/admin.actions";

export function ResetDataForm() {
  const { dict } = useI18n();
  const t = dict.reset;
  const { run, go, busy } = useAction();
  const form = useForm<ResetDataInput>({
    resolver: zodResolver(resetDataSchema),
    defaultValues: { confirmation: "", email: "", password: "", token: "" },
  });
  const { control } = form;

  const onSubmit = (values: ResetDataInput) =>
    run(
      () => resetDataAction(values),
      () => {
        toast.success(t.done);
        go("/dashboard");
      }
    );

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="max-w-lg space-y-4 rounded-md border border-destructive/40 p-4 sm:p-6"
      >
        <p className="text-sm">{t.warning}</p>
        <ul className="ml-4 list-disc space-y-1 text-sm text-muted-foreground">
          <li>{t.wipes}</li>
          <li>{t.keeps}</li>
        </ul>
        <TextField
          control={control}
          name="confirmation"
          label={t.typeToConfirm}
          placeholder="RESET"
        />
        <div className="space-y-4 rounded-md border border-destructive/30 bg-destructive/5 p-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">{t.confirmIdentity}</p>
            <p className="text-xs text-muted-foreground">{t.confirmIdentityHelp}</p>
          </div>
          <TextField control={control} name="email" type="email" label={t.email} />
          <TextField control={control} name="password" type="password" label={t.password} />
          <TextField
            control={control}
            name="token"
            label={t.authCode}
            placeholder={t.authCodePlaceholder}
          />
        </div>
        <Button type="submit" variant="destructive" disabled={busy}>
          {busy ? dict.common.saving : t.button}
        </Button>
      </form>
    </Form>
  );
}
