"use client";

import { useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { NumberInput } from "@/components/ui/number-input";
import { OptionSelect } from "@/components/ui/option-select";
import { ppnOn, resolveSaleDiscount } from "@/lib/company";
import { formatIDR, formatNumber } from "@/lib/currency";

type AmountsForm = {
  isPpn?: boolean;
  discountRatePct?: number | null;
  discountAmount?: number | null;
  lines: { quantity: number; unitPrice: number }[];
};

/** What the goods, the discount and PPN on the form add up to. */
export function useSaleTotals() {
  const { control } = useFormContext<AmountsForm>();
  const [lines, isPpn, discountRatePct, discountAmount] = useWatch({
    control,
    name: ["lines", "isPpn", "discountRatePct", "discountAmount"],
  });
  const goods = lines.reduce((sum, l) => sum + (l.quantity || 0) * (l.unitPrice || 0), 0);
  const discount = resolveSaleDiscount(goods, { discountRatePct, discountAmount });
  const net = goods - discount.amount;
  const ppn = isPpn ? ppnOn(net) : 0;
  return { goods, discount, net, isPpn: !!isPpn, ppn, total: net + ppn };
}

/** The whole-invoice discount: a percentage of the goods or an amount in Rupiah. */
export function DiscountFields() {
  const { dict } = useI18n();
  const t = dict.sales;
  const { control, setValue, getValues } = useFormContext<AmountsForm>();
  const [mode, setMode] = useState<"none" | "percent" | "nominal">(() => {
    const { discountRatePct, discountAmount } = getValues();
    return discountRatePct ? "percent" : discountAmount ? "nominal" : "none";
  });

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="discount-mode">{t.discountLabel}</Label>
        <OptionSelect
          id="discount-mode"
          options={[
            { id: "none", label: t.discountNone },
            { id: "percent", label: t.discountPercent },
            { id: "nominal", label: t.discountNominal },
          ]}
          value={mode}
          onValueChange={(next) => {
            setMode(next);
            setValue("discountRatePct", undefined);
            setValue("discountAmount", undefined);
          }}
        />
      </div>
      {mode === "percent" && (
        <FormField
          control={control}
          name="discountRatePct"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.discountRate}</FormLabel>
              <FormControl>
                <NumberInput
                  ref={field.ref}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
      {mode === "nominal" && (
        <FormField
          control={control}
          name="discountAmount"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t.discountValue}</FormLabel>
              <FormControl>
                <CurrencyInput
                  ref={field.ref}
                  value={field.value}
                  onValueChange={field.onChange}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      )}
    </>
  );
}

/** The sum at the bottom of a sale or an order. */
export function SaleTotals() {
  const { dict } = useI18n();
  const t = dict.sales;
  const { goods, discount, net, isPpn, ppn, total } = useSaleTotals();
  return (
    <dl className="ml-auto w-full max-w-sm space-y-1 self-start rounded-md border p-4 text-sm tabular-nums">
      <Row label={t.subtotal} value={formatIDR(goods)} />
      {discount.amount > 0 && (
        <>
          <Row
            label={`${t.discountLine}${discount.ratePct == null ? "" : ` (${formatNumber(discount.ratePct)}%)`}`}
            value={`−${formatIDR(discount.amount)}`}
          />
          <Row label={t.dppLine} value={formatIDR(net)} />
        </>
      )}
      {isPpn && <Row label={t.ppnLine} value={formatIDR(ppn)} />}
      <div className="flex justify-between gap-4 border-t pt-1 text-base font-semibold">
        <dt>{dict.common.total}</dt>
        <dd>{formatIDR(total)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
