import { z } from "zod";
import { dateField } from "@/lib/validation/date";
import { quantityField } from "@/lib/validation/quantity";

export const purchaseLineSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  quantity: quantityField,
  unitCost: z.number().min(0, "Unit cost must be zero or more"),
});

export const purchaseSchema = z.object({
  date: dateField,
  // Jatuh tempo — when this purchase's payment is due. Optional (cash purchases).
  dueDate: dateField.optional(),
  supplierId: z.string().min(1, "Supplier is required"),
  paymentAccountId: z.string().min(1, "Payment account is required"),
  reference: z.string().optional(),
  lines: z.array(purchaseLineSchema).min(1, "At least one line is required"),
});

export type PurchaseInput = z.infer<typeof purchaseSchema>;
export type PurchaseLineInput = z.infer<typeof purchaseLineSchema>;
