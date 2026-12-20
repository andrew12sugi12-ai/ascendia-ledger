import { z } from "zod";

// A Perakitan (assembly) build. `quantity` is the number of units that passed
// QC and were produced; `reworkCount` records units sent back at QC.
export const assemblyOrderSchema = z.object({
  bikeId: z.string().min(1, "Pick a bike to assemble"),
  quantity: z.number().positive("Quantity must be greater than zero"),
  reworkCount: z.number().int("Rework count must be a whole number").min(0).optional(),
  date: z.coerce.date().optional(),
  note: z.string().max(500).optional(),
});

export type AssemblyOrderInput = z.infer<typeof assemblyOrderSchema>;
