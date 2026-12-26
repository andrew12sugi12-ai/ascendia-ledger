"use server";

import { salesmanSchema, type SalesmanInput } from "@/lib/validation/salesman";
import { mutate, requireAccounting, requireAdmin } from "@/server/action";
import * as salesmen from "@/server/services/salesmen.service";

export async function createSalesmanAction(input: SalesmanInput) {
  return mutate(async () => {
    await requireAccounting();
    const { id } = await salesmen.createSalesman(salesmanSchema.parse(input));
    return { id };
  });
}

export async function updateSalesmanAction(id: string, input: SalesmanInput) {
  return mutate(async () => {
    await requireAccounting();
    await salesmen.updateSalesman(id, salesmanSchema.parse(input));
    return { id };
  });
}

export async function deleteSalesmanAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await salesmen.deleteSalesman(id, admin.id);
  });
}
