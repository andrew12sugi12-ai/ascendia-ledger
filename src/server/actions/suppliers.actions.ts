"use server";

import { supplierSchema, type SupplierInput } from "@/lib/validation/supplier";
import { mutate, requireAccounting, requireAdmin } from "@/server/action";
import * as suppliers from "@/server/services/suppliers.service";

export async function createSupplierAction(input: SupplierInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await suppliers.createSupplier(supplierSchema.parse(input), user.id);
    return { id };
  });
}

export async function updateSupplierAction(id: string, input: SupplierInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await suppliers.updateSupplier(id, supplierSchema.parse(input), user.id);
    return { id };
  });
}

export async function deleteSupplierAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await suppliers.deleteSupplier(id, admin.id);
  });
}
