import { isCkd, sellableUnits, type StockedProduct } from "@/lib/stock";

type Amount = { toString(): string };

type Valued = Omit<StockedProduct, "components"> & {
  unitCost: Amount;
  components: {
    quantity: Amount;
    component: { quantityOnHand: Amount; reservedQty: Amount; unitCost: Amount };
  }[];
};

/**
 * What a product is worth in stock. A CKD bike has no stock of its own (its parts
 * are counted where they lie), so it shows what one costs and how many the parts
 * are enough for.
 */
export function stockValue(p: Valued) {
  if (isCkd(p)) {
    const unitCost = p.components.reduce(
      (sum, c) => sum + Number(c.quantity) * Number(c.component.unitCost),
      0
    );
    return { ckd: true, quantity: sellableUnits(p), unitCost, value: 0 };
  }
  const quantity = Number(p.quantityOnHand);
  const unitCost = Number(p.unitCost);
  return { ckd: false, quantity, unitCost, value: quantity * unitCost };
}

export const totalValue = (rows: { stock: { value: number } }[]) =>
  rows.reduce((sum, r) => sum + r.stock.value, 0);
