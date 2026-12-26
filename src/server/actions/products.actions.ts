"use server";

import { z } from "zod";
import { productSchema, type ProductInput } from "@/lib/validation/product";
import { mutate, requireAccounting } from "@/server/action";
import * as products from "@/server/services/products.service";

export async function createProductAction(input: ProductInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await products.createProduct(productSchema.parse(input), user.id);
    return { id };
  });
}

export async function updateProductAction(id: string, input: ProductInput) {
  return mutate(async () => {
    await requireAccounting();
    await products.updateProduct(id, productSchema.parse(input));
    return { id };
  });
}

export async function deleteProductAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await products.deleteProduct(id, user.id);
  });
}

const adjustStockSchema = z.object({
  productId: z.string().min(1),
  actualQuantity: z.number().min(0, "Quantity must be zero or more"),
  reason: z.string().min(1, "Reason is required").max(200),
});

/** Set the stock to what was counted on the shelf. */
export async function adjustStockAction(input: z.infer<typeof adjustStockSchema>) {
  return mutate(async () => {
    const user = await requireAccounting();
    await products.adjustStock({ ...adjustStockSchema.parse(input), createdById: user.id });
  });
}
