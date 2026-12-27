"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ProductLines, type ProductOption } from "@/components/products/product-lines";
import { ArrivalChoice } from "@/components/purchases/arrival-choice";
import { sharedValues, type SharedValues } from "@/components/purchases/new-purchase";
import { Button } from "@/components/ui/button";
import { DateField, NoteField } from "@/components/ui/fields";
import { Field, Form } from "@/components/ui/form";
import type { Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { purchaseOrderSchema, type PurchaseOrderInput } from "@/lib/validation/purchase-order";
import { savePurchaseOrderAction } from "@/server/actions/purchase-orders.actions";

type Supplier = Option & { leadDays: number | null };

/** The day the goods should be here, going by how long this supplier usually takes. */
function usualArrival(suppliers: Supplier[], { supplierId, date }: PurchaseOrderInput) {
  const days = suppliers.find((s) => s.id === supplierId)?.leadDays;
  return days && date ? new Date(date.getTime() + days * 86_400_000) : undefined;
}

export function PurchaseOrderForm({
  orderId = null,
  suppliers,
  products,
  defaultValues,
  onSwitch,
}: {
  orderId?: string | null;
  suppliers: Supplier[];
  products: ProductOption[];
  defaultValues: PurchaseOrderInput;
  /** For a new one: what to do when its goods turn out to be here already. */
  onSwitch?: (typed: SharedValues) => void;
}) {
  const { dict } = useI18n();
  const t = dict.po;
  const { run, go, busy } = useAction();
  const form = useForm<PurchaseOrderInput>({
    resolver: zodResolver(purchaseOrderSchema),
    defaultValues: orderId
      ? defaultValues
      : { ...defaultValues, expectedDate: usualArrival(suppliers, defaultValues) },
  });
  const { control } = form;
  const total = form
    .watch("lines")
    .reduce((sum, l) => sum + (l.quantity || 0) * (l.unitCost || 0), 0);

  const onSubmit = (values: PurchaseOrderInput) =>
    run(
      () => savePurchaseOrderAction(orderId, values),
      ({ id }) => {
        toast.success(t.saved);
        go(`/purchases/orders/${id}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        {onSwitch && (
          <ArrivalChoice
            arrived={false}
            onSwitch={() => onSwitch(sharedValues(form.getValues()))}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field control={control} name="supplierId" label={dict.purchases.supplier}>
            {(field) => (
              <SearchSelect
                ref={field.ref}
                options={suppliers}
                placeholder={dict.purchases.selectSupplier}
                value={field.value}
                onValueChange={(id) => {
                  field.onChange(id);
                  if (orderId || form.getFieldState("expectedDate").isDirty) return;
                  form.setValue("expectedDate", usualArrival(suppliers, form.getValues()));
                }}
              />
            )}
          </Field>
          <DateField control={control} name="date" label={dict.common.date} />
          <DateField
            control={control}
            name="expectedDate"
            label={t.expected}
            help={t.expectedHelp}
          />
          <NoteField
            control={control}
            name="notes"
            label={t.notes}
            className="sm:col-span-2 lg:col-span-3"
          />
        </div>

        <ProductLines
          products={products}
          priceField="unitCost"
          priceLabel={dict.products.unitCost}
        />

        <p className="ml-auto flex w-full max-w-sm justify-between rounded-md border p-4 font-semibold tabular-nums">
          <span>{t.value}</span>
          <span>{formatIDR(total)}</span>
        </p>

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.saveOrder}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go(orderId ? `/purchases/orders/${orderId}` : "/purchases")}
          >
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
