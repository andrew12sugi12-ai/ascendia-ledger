import { z } from "zod";
import { saleLineSchema } from "@/lib/validation/sale";

/** An order a salesman files. It is always on credit, and dated when approved. */
export const draftOrderSchema = z.object({
  customerId: z.string().min(1, "Choose a customer"),
  salesmanId: z.string().nullish(),
  // The number of the toko's own order (No. PO).
  customerPo: z.string().max(120).nullish(),
  isPpn: z.boolean().optional(),
  discountRatePct: z.number().min(0).max(100).nullish(),
  discountAmount: z.number().min(0).nullish(),
  lines: z.array(saleLineSchema).min(1, "Add at least one item"),
});

export type DraftOrderFormInput = z.infer<typeof draftOrderSchema>;
