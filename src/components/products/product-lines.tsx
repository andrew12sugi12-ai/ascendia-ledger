"use client";

import { Plus, Trash2 } from "lucide-react";
import { useFieldArray, useFormContext, useWatch } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import { LineHelp } from "@/components/sales/sale-help";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { NumberInput } from "@/components/ui/number-input";
import { SearchSelect, type SearchOption } from "@/components/ui/search-select";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { cn } from "@/lib/utils";

export type ProductOption = SearchOption & {
  /** Becomes the line's price when the product is chosen. */
  price?: number;
  /** What can still be sold. Purchases leave it out. */
  available?: number;
};

type PriceField = "unitPrice" | "unitCost";
type LinesForm = {
  lines: ({ productId: string; quantity: number } & Record<PriceField, number>)[];
};

const COLUMNS =
  "grid-cols-[6rem_minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_6.5rem_10rem_9rem_2rem]";

/** What a sale, an order or a purchase consists of: its products, one per line. */
export function ProductLines({
  products,
  priceField,
  priceLabel,
}: {
  products: ProductOption[];
  priceField: PriceField;
  priceLabel: string;
}) {
  const { dict } = useI18n();
  const { control, setValue } = useFormContext<LinesForm>();
  const { fields, append, remove } = useFieldArray({ control, name: "lines" });
  const lines = useWatch({ control, name: "lines" });

  const byId = new Map(products.map((p) => [p.id, p]));
  const options = products.map((p) => ({
    ...p,
    hint:
      p.available === undefined ? undefined : fill(dict.sales.inStock, { qty: p.available }),
  }));
  // One product may be on several lines; they share the same stock.
  const wanted = new Map<string, number>();
  for (const l of lines) {
    wanted.set(l.productId, (wanted.get(l.productId) ?? 0) + (l.quantity || 0));
  }

  return (
    <div className="space-y-3">
      <div
        className={cn(
          "hidden gap-3 border-b pb-2 text-sm font-medium text-muted-foreground sm:grid",
          COLUMNS
        )}
      >
        <span>{dict.purchases.product}</span>
        <span className="text-right">{dict.common.quantity}</span>
        <span className="text-right">{priceLabel}</span>
        <span className="text-right">{dict.purchases.lineTotal}</span>
      </div>

      {fields.map((row, i) => {
        const line = lines[i];
        const product = byId.get(line?.productId);
        const available = product?.available;
        const price = line?.[priceField] || 0;
        const total = formatIDR((line?.quantity || 0) * price);
        return (
          <div key={row.id} className={cn("grid items-start gap-3 border-b pb-3", COLUMNS)}>
            <FormField
              control={control}
              name={`lines.${i}.productId`}
              render={({ field }) => (
                <FormItem className="col-span-3 gap-1 sm:col-span-1">
                  <FormLabel className="sr-only">{dict.purchases.product}</FormLabel>
                  <FormControl>
                    <SearchSelect
                      ref={field.ref}
                      options={options}
                      placeholder={dict.purchases.selectProduct}
                      value={field.value}
                      onValueChange={(id) => {
                        field.onChange(id);
                        const listPrice = byId.get(id)?.price;
                        if (listPrice !== undefined) {
                          setValue(`lines.${i}.${priceField}`, listPrice, { shouldDirty: true });
                        }
                      }}
                    />
                  </FormControl>
                  {available !== undefined && (wanted.get(line.productId) ?? 0) > available && (
                    <p className="text-xs text-destructive">
                      {fill(dict.sales.onlyInStock, { qty: available })}
                    </p>
                  )}
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name={`lines.${i}.quantity`}
              render={({ field }) => (
                <FormItem className="gap-1">
                  <FormLabel className="text-xs text-muted-foreground sm:sr-only">
                    {dict.common.quantity}
                  </FormLabel>
                  <FormControl>
                    <NumberInput
                      ref={field.ref}
                      value={field.value}
                      onValueChange={field.onChange}
                    />
                  </FormControl>
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
            <FormField
              control={control}
              name={`lines.${i}.${priceField}`}
              render={({ field }) => (
                <FormItem className="gap-1">
                  <FormLabel className="text-xs text-muted-foreground sm:sr-only">
                    {priceLabel}
                  </FormLabel>
                  <FormControl>
                    <CurrencyInput
                      ref={field.ref}
                      value={field.value}
                      onValueChange={(v) => field.onChange(v ?? 0)}
                    />
                  </FormControl>
                  {product && price === 0 && (
                    <p className="text-xs text-warning">{dict.common.freeGoods}</p>
                  )}
                  <FormMessage className="text-xs" />
                </FormItem>
              )}
            />
            <span className="hidden min-w-0 pt-1.5 text-right text-sm tabular-nums sm:block">
              {total}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="self-end sm:self-start"
              aria-label={dict.common.removeLine}
              disabled={fields.length <= 1}
              onClick={() => remove(i)}
            >
              <Trash2 className="size-4" />
            </Button>
            {priceField === "unitPrice" && <LineHelp index={i} />}
            <p className="col-span-3 flex justify-between text-sm sm:hidden">
              <span className="text-muted-foreground">{dict.purchases.lineTotal}</span>
              <span className="font-medium tabular-nums">{total}</span>
            </p>
          </div>
        );
      })}

      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() =>
          append({ productId: "", quantity: 1, [priceField]: 0 } as unknown as LinesForm["lines"][number])
        }
      >
        <Plus className="size-4" />
        {dict.common.addLine}
      </Button>
    </div>
  );
}
