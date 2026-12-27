import { z } from "zod";
import { dateField } from "@/lib/validation/date";
import { purchaseLineSchema } from "@/lib/validation/purchase";

export const purchaseOrderSchema = z.object({
  supplierId: z.string().min(1, "Supplier is required"),
  date: dateField,
  /** When the goods should be in the warehouse. */
  expectedDate: dateField.optional(),
  notes: z.string().trim().max(1000).optional(),
  lines: z
    .array(purchaseLineSchema)
    .min(1, "At least one line is required")
    .superRefine((lines, ctx) => {
      lines.forEach((line, i) => {
        if (line.productId && lines.findIndex((l) => l.productId === line.productId) < i) {
          ctx.addIssue({
            code: "custom",
            message: "This product is already on the order",
            path: [i, "productId"],
          });
        }
      });
    }),
});

export const portArrivalSchema = z.object({
  portDate: dateField,
  expectedDate: dateField.optional(),
});

export type PortArrivalInput = z.infer<typeof portArrivalSchema>;
export type PurchaseOrderInput = z.infer<typeof purchaseOrderSchema>;
