import { z } from "zod";

const ids = z.array(z.string().min(1)).min(1, "Choose at least one transaction").max(200);

/** Bank lines and journal entries that are the same money. */
export const bankPairSchema = z.object({ lineIds: ids, entryIds: ids });

export type BankPairInput = z.infer<typeof bankPairSchema>;
