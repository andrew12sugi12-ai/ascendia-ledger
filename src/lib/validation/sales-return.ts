import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const salesReturnSchema = z.object({
  saleId: z.string().min(1),
  date: dateField,
  reason: z.string().optional(),
  number: z.string().optional(),
  restock: z.boolean(),
  lines: z
    .array(
      z.object({
        saleLineId: z.string().min(1),
        quantity: z.number().min(0),
      })
    )
    .min(1),
});

export type SalesReturnFormInput = z.infer<typeof salesReturnSchema>;
