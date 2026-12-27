import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const PAYMENT_TYPES = ["CUSTOMER_RECEIPT", "SUPPLIER_PAYMENT"] as const;
export const PAYMENT_METHODS = ["CASH", "TRANSFER", "GIRO", "CEK"] as const;

export const paymentSchema = z
  .object({
    date: dateField,
    type: z.enum(PAYMENT_TYPES),
    method: z.enum(PAYMENT_METHODS),
    customerId: z.string().optional(),
    supplierId: z.string().optional(),
    // A deposit for goods on order from this supplier.
    purchaseOrderId: z.string().optional(),
    accountId: z.string().min(1, "Account is required"),
    amount: z.number().positive("Amount must be greater than zero"),
    // Actual IDR through the cash/bank account (foreign-currency settlements).
    // Optional; when omitted it equals `amount` (ordinary IDR payment).
    cashAmount: z.number().positive("Cash amount must be greater than zero").optional(),
    // Early-payment discount (customer receipt). Reduces revenue via 4900.
    discount: z.number().min(0).optional(),
    // Giro/cek instrument detail (only for method GIRO/CEK).
    instrumentNumber: z.string().optional(),
    instrumentBank: z.string().optional(),
    dueDate: dateField.optional(),
    reference: z.string().optional(),
    memo: z.string().optional(),
  })
  .refine((p) => p.type !== "CUSTOMER_RECEIPT" || !!p.customerId, {
    message: "Select who this payment is for",
    path: ["customerId"],
  })
  .refine((p) => p.type !== "SUPPLIER_PAYMENT" || !!p.supplierId, {
    message: "Select who this payment is for",
    path: ["supplierId"],
  })
  .refine(
    (p) => (p.method === "GIRO" || p.method === "CEK" ? !!p.instrumentNumber : true),
    { message: "Giro/cek number is required", path: ["instrumentNumber"] }
  );

export type PaymentInput = z.infer<typeof paymentSchema>;

/** What the bank did with a giro/cek, and on which day. */
export const giroClearSchema = z.object({ date: dateField });
export const giroBounceSchema = z.object({
  date: dateField,
  reason: z.string().trim().min(1, "Enter why the bank refused it (the SKP reason)"),
});

export type GiroClearInput = z.infer<typeof giroClearSchema>;
export type GiroBounceInput = z.infer<typeof giroBounceSchema>;
