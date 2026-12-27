"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { History } from "lucide-react";
import { useFormContext, useWatch } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { lastPricesAction } from "@/server/actions/last-prices.actions";
import type { LastPrices } from "@/server/services/last-prices.service";

// What this toko paid the last time, below each line of a sale or an order.

const LastPricesContext = createContext<LastPrices>({});

type LinesForm = {
  customerId: string;
  lines: { productId: string; unitPrice: number }[];
};

function useLastPrices(customerId: string, exceptSaleId?: string): LastPrices {
  const [loaded, setLoaded] = useState<{ customerId: string; prices: LastPrices }>();
  useEffect(() => {
    if (!customerId) return;
    let current = true;
    lastPricesAction(customerId, exceptSaleId)
      .then((result) => {
        if (current && result.ok) setLoaded({ customerId, prices: result.data });
      })
      .catch(() => {}); // Only a help: without it the form works the same.
    return () => {
      current = false;
    };
  }, [customerId, exceptSaleId]);
  return loaded && loaded.customerId === customerId ? loaded.prices : {};
}

export function SaleHelp({
  saleId,
  children,
}: {
  /** The sale being edited: its own prices are not "the last time". */
  saleId?: string;
  children: ReactNode;
}) {
  const { control } = useFormContext<LinesForm>();
  const last = useLastPrices(useWatch({ control, name: "customerId" }), saleId);
  return <LastPricesContext value={last}>{children}</LastPricesContext>;
}

/** The small print below a line. */
export function LineHelp({ index }: { index: number }) {
  const t = useI18n().dict.sales;
  const last = useContext(LastPricesContext);
  const { control, setValue } = useFormContext<LinesForm>();
  const line = useWatch({ control, name: `lines.${index}` });
  const before = line?.productId ? last[line.productId] : undefined;
  if (!before) return null;

  const same = before.price === line.unitPrice;
  return (
    <p className="col-span-full flex items-start gap-1.5 text-xs text-muted-foreground">
      <History className="mt-px size-3.5 shrink-0" />
      <span className="min-w-0 wrap-anywhere">
        {fill(same ? t.sameAsLast : t.lastPrice, {
          price: formatIDR(before.price),
          date: before.date.toLocaleDateString("id-ID"),
        })}{" "}
        {!same && (
          <button
            type="button"
            className="font-medium text-foreground underline underline-offset-2"
            onClick={() =>
              setValue(`lines.${index}.unitPrice`, before.price, {
                shouldDirty: true,
                shouldValidate: true,
              })
            }
          >
            {t.usePrice}
          </button>
        )}
      </span>
    </p>
  );
}
