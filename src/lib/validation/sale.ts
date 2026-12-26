import { z } from "zod";
import { dateField } from "@/lib/validation/date";
import { quantityField } from "@/lib/validation/quantity";

export const saleLineSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  quantity: quantityField,
  unitPrice: z.number().min(0, "Unit price must be zero or more"),
});

export const saleSchema = z.object({
  date: dateField,
  // Jatuh tempo — when this sale's payment is due. Optional (cash sales).
  dueDate: dateField.optional(),
  customerId: z.string().min(1, "Customer is required"),
  salesmanId: z.string().optional().or(z.literal("")),
  paymentAccountId: z.string().min(1, "Payment account is required"),
  // The invoice number. Left empty, the sale gets the next one.
  reference: z.string().max(60).optional(),
  customerPo: z.string().max(120).optional(),
  // PPN (output VAT): charge an 11%-effective Faktur Pajak on this sale.
  isPpn: z.boolean().optional(),
  fakturNumber: z.string().max(60).optional(),
  // Whole-nota discount (potongan). Provide EITHER a percentage of the subtotal
  // (discountRatePct) OR a fixed Rupiah amount (discountAmount). The service
  // resolves the final Rupiah value and caps it at the subtotal.
  discountRatePct: z.number().min(0).max(100).optional(),
  discountAmount: z.number().min(0).optional(),
  lines: z.array(saleLineSchema).min(1, "At least one line is required"),
});

export type SaleInput = z.infer<typeof saleSchema>;
export type SaleLineInput = z.infer<typeof saleLineSchema>;
