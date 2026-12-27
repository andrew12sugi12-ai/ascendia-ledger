"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ProductLines, type ProductOption } from "@/components/products/product-lines";
import { DiscountFields, SaleTotals } from "@/components/sales/discount-fields";
import { SaleHelp } from "@/components/sales/sale-help";
import { Button } from "@/components/ui/button";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { draftOrderSchema, type DraftOrderFormInput } from "@/lib/validation/order";
import { createDraftOrderAction } from "@/server/actions/orders.actions";

const NOBODY = "none";

type Props = {
  customers: Option[];
  products: ProductOption[];
  /** Only for an admin, who files orders for others. A salesman's own order is theirs. */
  salesmen?: Option[];
};

export function SalesmanOrderForm(props: Props) {
  const form = useForm<DraftOrderFormInput>({
    resolver: zodResolver(draftOrderSchema),
    defaultValues: {
      customerId: "",
      salesmanId: "",
      customerPo: "",
      isPpn: false,
      lines: [{ productId: "", quantity: 1, unitPrice: 0 }],
    },
  });
  return (
    <Form {...form}>
      <SaleHelp>
        <OrderFields form={form} {...props} />
      </SaleHelp>
    </Form>
  );
}

function OrderFields({
  form,
  customers,
  products,
  salesmen,
}: Props & { form: UseFormReturn<DraftOrderFormInput> }) {
  const { dict } = useI18n();
  const t = dict.salesman;
  const { run, busy } = useAction();
  // Counts the orders filed, to start each one with fresh fields.
  const [filed, setFiled] = useState(0);
  const { control } = form;

  const onSubmit = (values: DraftOrderFormInput) =>
    run(
      () => createDraftOrderAction(values),
      () => {
        toast.success(t.orderSubmitted);
        form.reset();
        setFiled((n) => n + 1);
      }
    );

  return (
    <form
      noValidate
      onSubmit={form.handleSubmit(onSubmit)}
      className="space-y-6 rounded-lg border p-4 sm:p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field control={control} name="customerId" label={t.customer}>
          {(field) => (
            <SearchSelect
              ref={field.ref}
              options={customers}
              placeholder={t.selectCustomer}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        </Field>
        {salesmen && (
          <Field control={control} name="salesmanId" label={t.salesman}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[{ id: NOBODY, label: t.noSalesman }, ...salesmen]}
                value={field.value || NOBODY}
                onValueChange={(id) => field.onChange(id === NOBODY ? "" : id)}
              />
            )}
          </Field>
        )}
        <Field control={control} name="customerPo" label={dict.sales.customerPo}>
          {(field) => (
            <Input placeholder={t.optional} {...field} value={field.value ?? ""} />
          )}
        </Field>
      </div>

      <ProductLines
        products={products}
        priceField="unitPrice"
        priceLabel={dict.sales.unitPrice}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Field
            control={control}
            name="isPpn"
            label={dict.sales.ppnLabel}
            className="sm:col-span-2"
          >
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[
                  { id: "no", label: dict.sales.ppnOff },
                  { id: "yes", label: dict.sales.ppnOn },
                ]}
                value={field.value ? "yes" : "no"}
                onValueChange={(id) => field.onChange(id === "yes")}
              />
            )}
          </Field>
          <DiscountFields key={filed} />
        </div>
        <SaleTotals />
      </div>

      <Button type="submit" disabled={busy} className="w-full sm:w-auto">
        {busy ? dict.common.saving : t.submitOrder}
      </Button>
    </form>
  );
}
