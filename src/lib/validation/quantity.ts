import { z } from "zod";

/** A quantity above zero. The database keeps three decimals; more would be lost. */
export const quantityField = z
  .number()
  .positive("Quantity must be greater than zero")
  .refine((n) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-6, "Use at most 3 decimals");
