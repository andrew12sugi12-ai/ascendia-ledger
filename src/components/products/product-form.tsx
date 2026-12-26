"use client";

import { Plus, Trash2 } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import {
  PRODUCT_CATEGORIES,
  productSchema,
  type ProductInput,
} from "@/lib/validation/product";
import { createProductAction, updateProductAction } from "@/server/actions/products.actions";

const LIST = "/products";

export function ProductForm({
  productId,
  defaultValues,
  componentOptions,
}: {
  productId?: string;
  defaultValues?: ProductInput;
  componentOptions: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.products;
  const { run, go, busy } = useAction();
  const form = useForm<ProductInput>({
    resolver: zodResolver(productSchema),
    defaultValues: defaultValues ?? {
      sku: "",
      name: "",
      description: "",
      category: "SPAREPART",
      unitPrice: 0,
      isActive: true,
      openingQuantity: 0,
      openingUnitCost: 0,
      components: [],
      assembled: false,
      assemblyCommission: 0,
    },
  });
  const { control } = form;
  const parts = useFieldArray({ control, name: "components" });
  const [category, components = [], assembled] = useWatch({
    control,
    name: ["category", "components", "assembled"],
  });
  const isBike = category === "BICYCLE";
  // A CKD bike (a parts list, not assembled in advance) has no stock of its own.
  const hasStock = !isBike || assembled || components.length === 0;

  const onSubmit = (values: ProductInput) => {
    // The parts list is only on screen for a bike.
    const input = isBike
      ? values
      : { ...values, components: [], assembled: false, assemblyCommission: 0 };
    return run(
      () => (productId ? updateProductAction(productId, input) : createProductAction(input)),
      () => {
        toast.success(productId ? t.productUpdated : t.productCreated);
        go(LIST);
      }
    );
  };

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-[12rem_minmax(0,1fr)]">
          <Field control={control} name="sku" label={t.sku}>
            {(field) => <Input placeholder="BIKE-001" autoComplete="off" {...field} />}
          </Field>
          <Field control={control} name="name" label={dict.common.name}>
            {(field) => <Input placeholder='Mountain Bike 26"' autoComplete="off" {...field} />}
          </Field>
        </div>
        <Field control={control} name="description" label={dict.common.description}>
          {(field) => (
            <Input placeholder={dict.common.optional} {...field} value={field.value ?? ""} />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="unitPrice" label={t.listPrice} help={t.listPriceHelp}>
            {(field) => (
              <CurrencyInput
                ref={field.ref}
                value={field.value}
                onValueChange={(v) => field.onChange(v ?? 0)}
              />
            )}
          </Field>
          <Field control={control} name="isActive" label={dict.common.status}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[
                  { id: "yes", label: dict.common.active },
                  { id: "no", label: dict.common.inactive },
                ]}
                value={field.value ? "yes" : "no"}
                onValueChange={(id) => field.onChange(id === "yes")}
              />
            )}
          </Field>
        </div>
        <Field control={control} name="category" label={t.category} help={t.categoryHelp}>
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={PRODUCT_CATEGORIES.map((id) => ({ id, label: dict.categories[id] }))}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        </Field>
        {hasStock && (
          <Field control={control} name="minStock" label={t.minStock} help={t.minStockHelp}>
            {(field) => (
              <NumberInput
                ref={field.ref}
                placeholder={dict.common.optional}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        )}

        {isBike && (
          <div className="space-y-4 rounded-md border p-4">
            <Field
              control={control}
              name="assembled"
              label={t.bikeType}
              help={assembled ? t.bikeTypeAssembledHelp : t.bikeTypeCkdHelp}
            >
              {(field) => (
                <OptionSelect
                  ref={field.ref}
                  options={[
                    { id: "ckd", label: t.bikeTypeCkd },
                    { id: "assembled", label: t.bikeTypeAssembled },
                  ]}
                  value={field.value ? "assembled" : "ckd"}
                  onValueChange={(id) => field.onChange(id === "assembled")}
                />
              )}
            </Field>
            {assembled && (
              <Field
                control={control}
                name="assemblyCommission"
                label={t.assemblyCommission}
                help={t.assemblyCommissionHelp}
              >
                {(field) => (
                  <CurrencyInput
                    ref={field.ref}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v ?? 0)}
                  />
                )}
              </Field>
            )}
            <div>
              <p className="text-sm font-medium">{t.components}</p>
              <p className="text-xs text-muted-foreground">
                {assembled ? t.recipeHelp : t.componentsHelp}
              </p>
            </div>
            {parts.fields.map((row, i) => (
              <div key={row.id} className="flex items-start gap-2">
                <Field
                  control={control}
                  name={`components.${i}.componentId`}
                  label={<span className="sr-only">{t.component}</span>}
                  className="min-w-0 flex-1"
                >
                  {(field) => (
                    <SearchSelect
                      ref={field.ref}
                      options={componentOptions}
                      placeholder={t.selectComponent}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                </Field>
                <Field
                  control={control}
                  name={`components.${i}.quantity`}
                  label={<span className="sr-only">{dict.common.quantity}</span>}
                  className="w-24"
                >
                  {(field) => (
                    <NumberInput
                      ref={field.ref}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  )}
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="mt-2"
                  aria-label={t.removeComponent}
                  onClick={() => parts.remove(i)}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => parts.append({ componentId: "", quantity: 1 })}
            >
              <Plus />
              {t.addComponent}
            </Button>
          </div>
        )}

        {!productId && hasStock && (
          <div className="space-y-4 rounded-md border p-4">
            <div>
              <p className="text-sm font-medium">{t.openingStock}</p>
              <p className="text-xs text-muted-foreground">{t.openingStockHelp}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field control={control} name="openingQuantity" label={t.quantityOnHand}>
                {(field) => (
                  <NumberInput
                    ref={field.ref}
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              </Field>
              <Field control={control} name="openingUnitCost" label={t.costPerUnit}>
                {(field) => (
                  <CurrencyInput
                    ref={field.ref}
                    value={field.value}
                    onValueChange={(v) => field.onChange(v ?? 0)}
                  />
                )}
              </Field>
            </div>
          </div>
        )}

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : productId ? dict.common.saveChanges : t.createProduct}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
