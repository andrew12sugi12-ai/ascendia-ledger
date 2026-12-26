"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  CountField,
  DateField,
  MoneyField,
  NoteField,
  SelectField,
  TextField,
} from "@/components/ui/fields";
import { Form } from "@/components/ui/form";
import type { Option } from "@/components/ui/option-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";
import { fill } from "@/lib/i18n/fill";
import { businessToday } from "@/lib/report-dates";
import { fixedAssetSchema, type FixedAssetFormInput } from "@/lib/validation/fixed-asset";
import { createFixedAssetAction } from "@/server/actions/fixed-assets.actions";

export function FixedAssetForm({
  assetAccounts,
  accumulatedAccounts,
  expenseAccounts,
  fundingAccounts,
  usual,
}: {
  assetAccounts: Option[];
  accumulatedAccounts: Option[];
  expenseAccounts: Option[];
  fundingAccounts: Option[];
  /** The usual accounts, already chosen. */
  usual: Pick<FixedAssetFormInput, "assetAccountId" | "accumulatedAccountId" | "expenseAccountId">;
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  const { run, go, busy } = useAction();
  const form = useForm<FixedAssetFormInput>({
    resolver: zodResolver(fixedAssetSchema),
    defaultValues: {
      name: "",
      category: "",
      reference: "",
      acquisitionDate: businessToday(),
      acquisitionCost: 0,
      salvageValue: 0,
      usefulLifeMonths: 60,
      method: "STRAIGHT_LINE",
      ...usual,
      postAcquisition: true,
      fundingAccountId: "",
      notes: "",
    },
  });
  const { control } = form;
  const postAcquisition = useWatch({ control, name: "postAcquisition" });

  const onSubmit = (values: FixedAssetFormInput) =>
    run(
      () => createFixedAssetAction(values),
      ({ assetId }) => {
        toast.success(t.created);
        go(`/assets/${assetId}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.detailsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField
              control={control}
              name="name"
              label={t.name}
              placeholder={t.namePlaceholder}
              className="sm:col-span-2"
            />
            <TextField
              control={control}
              name="category"
              label={t.category}
              placeholder={t.categoryPlaceholder}
            />
            <TextField
              control={control}
              name="reference"
              label={t.reference}
              placeholder={dict.common.optional}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.depreciationTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <MoneyField control={control} name="acquisitionCost" label={t.acquisitionCost} />
            <DateField control={control} name="acquisitionDate" label={t.acquisitionDate} />
            <MoneyField control={control} name="salvageValue" label={t.salvageValue} />
            <CountField control={control} name="usefulLifeMonths" label={t.usefulLifeMonths} />
            <SelectField
              control={control}
              name="method"
              label={t.method}
              options={[
                { id: "STRAIGHT_LINE", label: dict.depreciationMethods.STRAIGHT_LINE },
                { id: "DECLINING_BALANCE", label: dict.depreciationMethods.DECLINING_BALANCE },
              ]}
              className="sm:col-span-2"
            />
            <SchedulePreview />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t.accountsTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <SelectField
              control={control}
              name="assetAccountId"
              label={t.assetAccount}
              options={assetAccounts}
            />
            <SelectField
              control={control}
              name="accumulatedAccountId"
              label={t.accumulatedAccount}
              options={accumulatedAccounts}
            />
            <SelectField
              control={control}
              name="expenseAccountId"
              label={t.expenseAccount}
              options={expenseAccounts}
              className="sm:col-span-2"
            />
            <label className="flex items-start gap-2 border-t pt-4 sm:col-span-2">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                {...form.register("postAcquisition")}
              />
              <span>
                <span className="block text-sm font-medium">{t.postAcquisition}</span>
                <span className="block text-xs text-muted-foreground">{t.postAcquisitionHelp}</span>
              </span>
            </label>
            {postAcquisition && (
              <SelectField
                control={control}
                name="fundingAccountId"
                label={t.fundingAccount}
                help={t.fundingAccountHint}
                options={fundingAccounts}
                className="sm:col-span-2"
              />
            )}
            <NoteField
              control={control}
              name="notes"
              label={t.notes}
              className="sm:col-span-2"
            />
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => go("/assets")}>
            {dict.common.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.create}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** What the schedule will look like, once there is enough to work it out. */
function SchedulePreview() {
  const t = useI18n().dict.assets;
  const [cost, salvage, months, method, startDate] = useWatch<
    FixedAssetFormInput,
    ["acquisitionCost", "salvageValue", "usefulLifeMonths", "method", "acquisitionDate"]
  >({
    name: ["acquisitionCost", "salvageValue", "usefulLifeMonths", "method", "acquisitionDate"],
  });
  if (!(months >= 1 && months <= 1200) || !startDate || cost <= salvage) return null;
  const rows = buildDepreciationSchedule({
    acquisitionCost: cost,
    salvageValue: salvage,
    usefulLifeMonths: Math.floor(months),
    method,
    startDate,
  });
  return (
    <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground sm:col-span-2">
      {fill(t.previewLine, {
        count: rows.length,
        first: formatIDR(rows[0].amount),
        depreciable: formatIDR(cost - salvage),
      })}
    </p>
  );
}
