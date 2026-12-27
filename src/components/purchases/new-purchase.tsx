"use client";

import { useState, type ComponentProps } from "react";
import { PurchaseOrderForm } from "@/components/purchases/order-form";
import { PurchaseForm } from "@/components/purchases/purchase-form";
import type { PurchaseOrderInput } from "@/lib/validation/purchase-order";

/** What both kinds of purchase ask for, kept when the choice between them changes. */
export type SharedValues = Pick<PurchaseOrderInput, "supplierId" | "date" | "lines">;

export const sharedValues = ({ supplierId, date, lines }: SharedValues): SharedValues => ({
  supplierId,
  date,
  lines: lines.map(({ productId, quantity, unitCost }) => ({ productId, quantity, unitCost })),
});

type Lists = Pick<ComponentProps<typeof PurchaseForm>, "accounts" | "products" | "openOrders"> &
  Pick<ComponentProps<typeof PurchaseOrderForm>, "suppliers">;

/** One form for a purchase, whether the goods are here or still have to come. */
export function NewPurchase({ start, ...lists }: { start: SharedValues } & Lists) {
  const [arrived, setArrived] = useState(true);
  const [values, setValues] = useState(start);
  const onSwitch = (typed: SharedValues) => {
    setValues(typed);
    setArrived(!arrived);
  };
  return arrived ? (
    <PurchaseForm {...lists} start={values} onSwitch={onSwitch} />
  ) : (
    <PurchaseOrderForm
      suppliers={lists.suppliers}
      products={lists.products}
      defaultValues={{ ...values, notes: "" }}
      onSwitch={onSwitch}
    />
  );
}
