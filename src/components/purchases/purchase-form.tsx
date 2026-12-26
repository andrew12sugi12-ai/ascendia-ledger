"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ProductLines, type ProductOption } from "@/components/products/product-lines";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { businessToday } from "@/lib/report-dates";
import { purchaseSchema, type PurchaseInput } from "@/lib/validation/purchase";
import { recordPurchaseAction, updatePurchaseAction } from "@/server/actions/purchases.actions";

export function PurchaseForm({
  suppliers,
  accounts,
  products,
  purchase,
}: {
  suppliers: Option[];
  accounts: Option[];
  products: ProductOption[];
  /** The purchase being edited. */
  purchase?: { id: string; values: PurchaseInput };
}) {
  const { dict } = useI18n();
  const { run, go, busy } = useAction();
  const form = useForm<PurchaseInput>({
    resolver: zodResolver(purchaseSchema),
    defaultValues: purchase?.values ?? {
      date: businessToday(),
      supplierId: "",
      paymentAccountId: "",
      reference: "",
      lines: [{ productId: "", quantity: 1, unitCost: 0 }],
    },
  });
  const { control } = form;
  const total = form
    .watch("lines")
    .reduce((sum, l) => sum + (l.quantity || 0) * (l.unitCost || 0), 0);

  const onSubmit = (values: PurchaseInput) =>
    run(
      () => (purchase ? updatePurchaseAction(purchase.id, values) : recordPurchaseAction(values)),
      ({ id }) => {
        toast.success(purchase ? dict.common.saved : dict.purchases.purchaseRecorded);
        go(`/purchases/${id}`);
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field control={control} name="supplierId" label={dict.purchases.supplier}>
            {(field) => (
              <SearchSelect
                ref={field.ref}
                options={suppliers}
                placeholder={dict.purchases.selectSupplier}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
          <Field control={control} name="paymentAccountId" label={dict.purchases.paymentAccount}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={accounts}
                placeholder={dict.journal.selectAccount}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
          <Field control={control} name="reference" label={dict.common.reference}>
            {(field) => <Input placeholder={dict.common.optional} {...field} />}
          </Field>
          <Field control={control} name="date" label={dict.common.date}>
            {(field) => (
              <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
            )}
          </Field>
          <Field control={control} name="dueDate" label={dict.contacts.dueDate}>
            {(field) => (
              <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
            )}
          </Field>
        </div>

        <ProductLines
          products={products}
          priceField="unitCost"
          priceLabel={dict.products.unitCost}
        />

        <p className="ml-auto flex w-full max-w-sm justify-between rounded-md border p-4 font-semibold tabular-nums">
          <span>{dict.common.total}</span>
          <span>{formatIDR(total)}</span>
        </p>

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy
              ? dict.common.saving
              : purchase
                ? dict.common.saveChanges
                : dict.purchases.recordPurchase}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go(purchase ? `/purchases/${purchase.id}` : "/purchases")}
          >
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
