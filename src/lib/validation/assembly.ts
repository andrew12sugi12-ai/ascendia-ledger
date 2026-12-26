import { z } from "zod";
import { dateField } from "@/lib/validation/date";

// A Perakitan (assembly) build. `quantity` is the number of units that passed
// QC and were produced; `reworkCount` records units sent back at QC.
export const assemblyOrderSchema = z.object({
  bikeId: z.string().min(1, "Pick a bike to assemble"),
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .positive("Quantity must be greater than zero"),
  reworkCount: z.number().int("Rework count must be a whole number").min(0).optional(),
  date: dateField,
  note: z.string().max(500).optional(),
});

export type AssemblyOrderInput = z.infer<typeof assemblyOrderSchema>;
