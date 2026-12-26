"use server";

import { salesReturnSchema, type SalesReturnFormInput } from "@/lib/validation/sales-return";
import { mutate, requireAccounting } from "@/server/action";
import { deleteSalesReturn, recordSalesReturn } from "@/server/services/sales-return.service";

export async function recordSalesReturnAction(input: SalesReturnFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const parsed = salesReturnSchema.parse(input);
    const { id } = await recordSalesReturn({
      ...parsed,
      lines: parsed.lines.filter((l) => l.quantity > 0),
      createdById: user.id,
    });
    return { id };
  });
}

export async function deleteSalesReturnAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deleteSalesReturn(id, user.id);
  });
}
