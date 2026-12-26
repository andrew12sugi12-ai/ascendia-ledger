"use client";

import { useEffect, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import type { Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAction } from "@/components/use-action";
import { ppnOn } from "@/lib/company";
import { formatIDR } from "@/lib/currency";
import { businessToday } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { landedCostSchema, type LandedCostFormInput } from "@/lib/validation/landed-cost";
import {
  previewLandedCostAction,
  recordLandedCostAction,
} from "@/server/actions/landed-cost.actions";
import type { previewLandedCost } from "@/server/services/landed-cost.service";

/** A product on the purchase, over all the lines it is on. */
export type LandedGoods = {
  productId: string;
  lineIds: string[];
  sku: string;
  name: string;
  value: number;
  purchasedQty: number;
  onHand: number;
  unitCost: number;
};

type Preview = Awaited<ReturnType<typeof previewLandedCost>>;

const COSTS = ["freight", "insurance", "beaMasuk"] as const;
const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export function LandedCostForm({
  purchaseId,
  goods,
  accounts,
}: {
  purchaseId: string;
  goods: LandedGoods[];
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.landedCost;
  const { run, go, busy } = useAction();
  const purchasePage = `/purchases/${purchaseId}`;
  const form = useForm<LandedCostFormInput>({
    resolver: zodResolver(landedCostSchema),
    defaultValues: {
      purchaseId,
      selectedLineIds: goods.flatMap((g) => g.lineIds),
      freight: 0,
      insurance: 0,
      beaMasuk: 0,
      ppnImpor: 0,
      offsetAccountId: "",
      date: businessToday(),
      reference: "",
    },
  });
  const { control, setValue } = form;
  const values = useWatch({ control });
  const { freight = 0, insurance = 0, beaMasuk = 0, ppnImpor = 0 } = values;
  const lineIds = values.selectedLineIds ?? [];

  // Built up from the supplier's price: FOB + freight + insurance = CIF, and
  // CIF + bea masuk = Nilai Impor, which is what PPN Impor is charged on.
  const fob = goods.reduce((sum, g) => sum + g.value, 0);
  const cif = fob + freight + insurance;
  const nilaiImpor = cif + beaMasuk;
  const costs = freight + insurance + beaMasuk;
  const usualPpn = ppnOn(nilaiImpor);
  const preview = usePreview(purchaseId, lineIds, costs);

  const toggle = (g: LandedGoods, on: boolean) =>
    setValue(
      "selectedLineIds",
      on ? [...lineIds, ...g.lineIds] : lineIds.filter((id) => !g.lineIds.includes(id)),
      { shouldValidate: form.formState.isSubmitted }
    );

  const onSubmit = (input: LandedCostFormInput) =>
    run(
      () => recordLandedCostAction(input),
      () => {
        toast.success(t.recorded);
        go(purchasePage);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid items-start gap-6 lg:grid-cols-5">
          <div className="space-y-6 lg:col-span-3">
            <Card>
              <CardHeader>
                <CardTitle>{t.chargesTitle}</CardTitle>
                <CardDescription>{t.chargesDesc}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5 sm:grid-cols-2">
                {COSTS.map((name) => (
                  <Field key={name} control={control} name={name} label={t[name]}>
                    {(field) => (
                      <CurrencyInput
                        ref={field.ref}
                        value={field.value}
                        onValueChange={(v) => field.onChange(v ?? 0)}
                      />
                    )}
                  </Field>
                ))}
                <div className="space-y-2">
                  <Field control={control} name="ppnImpor" label={t.ppnImpor}>
                    {(field) => (
                      <CurrencyInput
                        ref={field.ref}
                        value={field.value}
                        onValueChange={(v) => field.onChange(v ?? 0)}
                      />
                    )}
                  </Field>
                  {usualPpn > 0 && usualPpn !== ppnImpor && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setValue("ppnImpor", usualPpn, { shouldValidate: true })}
                    >
                      {t.ppnImporApply}: {formatIDR(usualPpn)}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t.paymentTitle}</CardTitle>
                <CardDescription>{t.paymentDesc}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-5 sm:grid-cols-2">
                <Field
                  control={control}
                  name="offsetAccountId"
                  label={t.offsetAccount}
                  className="sm:col-span-2"
                >
                  {(field) => (
                    <SearchSelect
                      ref={field.ref}
                      options={accounts}
                      placeholder={dict.expenseReq.selectAccount}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                </Field>
                <Field control={control} name="date" label={dict.common.date}>
                  {(field) => (
                    <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
                  )}
                </Field>
                <Field control={control} name="reference" label={t.reference}>
                  {(field) => <Input {...field} value={field.value ?? ""} />}
                </Field>
              </CardContent>
            </Card>
          </div>

          <Card className="lg:sticky lg:top-6 lg:col-span-2">
            <CardHeader>
              <CardTitle>{t.stackTitle}</CardTitle>
              <CardDescription>{t.stackDesc}</CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="space-y-2 text-sm">
                <Row label={t.goodsFob} value={fob} />
                <Row label={`+ ${t.colFreight}`} value={freight} />
                <Row label={`+ ${t.colInsurance}`} value={insurance} />
                <Row label={`= ${t.cif}`} value={cif} sum />
                <Row label={`+ ${t.colBea}`} value={beaMasuk} />
                <Row label={`= ${t.nilaiImpor}`} value={nilaiImpor} sum />
                <Row label={t.importCosts} value={costs} />
                <Row label={t.colPpn} value={ppnImpor} />
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 rounded-md bg-muted/50 px-3 py-2 font-medium">
                  <dt>{t.offsetTotal}</dt>
                  <dd className="ml-auto text-lg font-semibold tabular-nums">
                    {formatIDR(costs + ppnImpor)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{t.applyToProducts}</CardTitle>
            <CardDescription>{t.allocationDesc}</CardDescription>
          </CardHeader>
          <CardContent>
            <Table cards>
              <TableHeader>
                <TableRow>
                  <TableHead>{dict.purchases.product}</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    {t.inStock} / {t.purchased}
                  </TableHead>
                  <TableHead className="hidden text-right lg:table-cell">{t.toInventory}</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">{t.toCOGS}</TableHead>
                  <TableHead className="text-right">{t.allocated}</TableHead>
                  <TableHead className="text-right">{t.newUnitCost}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {goods.map((g) => {
                  const on = lineIds.includes(g.lineIds[0]);
                  const row = preview?.rows.find((r) => r.productId === g.productId);
                  const money = (n: number | undefined) => (n === undefined ? "—" : formatIDR(n));
                  return (
                    <TableRow key={g.productId} className={cn(!on && "opacity-50")}>
                      <TableCell className="whitespace-normal max-sm:col-span-2">
                        <label className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 accent-primary"
                            checked={on}
                            onChange={(e) => toggle(g, e.target.checked)}
                          />
                          <span>
                            {g.name}
                            <span className="block font-mono text-xs text-muted-foreground">
                              {g.sku}
                            </span>
                          </span>
                        </label>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {qty(g.onHand)} / {qty(g.purchasedQty)}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {money(row?.toInventory)}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {money(row?.toCOGS)}
                      </TableCell>
                      <TableCell className="tabular-nums sm:text-right">
                        <span className="mr-1.5 text-xs text-muted-foreground sm:hidden">
                          {t.allocated}
                        </span>
                        {money(row?.allocated)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          row && row.newUnitCost !== row.oldUnitCost && "font-medium text-primary"
                        )}
                      >
                        <span className="mr-1.5 text-xs font-normal text-muted-foreground sm:hidden">
                          {t.newUnitCost}
                        </span>
                        {formatIDR(row?.newUnitCost ?? g.unitCost)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              {preview && (
                <TableFooter>
                  <TableRow className="[&_td]:tabular-nums">
                    <TableCell>{dict.common.total}</TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="hidden text-right lg:table-cell">
                      {formatIDR(preview.totalToInventory)}
                    </TableCell>
                    <TableCell className="hidden text-right lg:table-cell">
                      {formatIDR(preview.totalToCOGS)}
                    </TableCell>
                    <TableCell className="text-right">{formatIDR(preview.total)}</TableCell>
                    <TableCell className="max-sm:hidden" />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
            {costs > 0 && lineIds.length === 0 && (
              <p className="mt-3 text-sm text-destructive">{t.noLinesSelected}</p>
            )}
          </CardContent>
        </Card>

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.record}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(purchasePage)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** What saving would do to each product, worked out by the server a moment after typing stops. */
function usePreview(purchaseId: string, lineIds: string[], costs: number) {
  const [answer, setAnswer] = useState<{ question: string; preview: Preview } | null>(null);
  const question = costs > 0 && lineIds.length > 0 ? JSON.stringify([lineIds, costs]) : null;

  useEffect(() => {
    if (!question) return;
    const [selectedLineIds, totalCost] = JSON.parse(question) as [string[], number];
    const timer = setTimeout(async () => {
      const res = await previewLandedCostAction({ purchaseId, selectedLineIds, totalCost });
      if (res.ok) setAnswer({ question, preview: res.data });
    }, 400);
    return () => clearTimeout(timer);
  }, [purchaseId, question]);

  return answer?.question === question ? answer.preview : null;
}

function Row({ label, value, sum }: { label: string; value: number; sum?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4", sum && "border-t pt-2 font-medium")}>
      <dt className={cn(!sum && "text-muted-foreground")}>{label}</dt>
      <dd className="tabular-nums">{formatIDR(value)}</dd>
    </div>
  );
}
