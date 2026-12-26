"use server";

import { assemblyOrderSchema, type AssemblyOrderInput } from "@/lib/validation/assembly";
import { mutate, requireRole } from "@/server/action";
import * as assembly from "@/server/services/assembly.service";

// Assembly (Perakitan) is done by the warehouse. Admins can do everything too.
const requireWarehouse = () => requireRole("WAREHOUSE", "ADMIN");

export async function createAssemblyAction(input: AssemblyOrderInput) {
  return mutate(async () => {
    const user = await requireWarehouse();
    const parsed = assemblyOrderSchema.parse(input);
    const { id, number } = await assembly.createAssemblyOrder({ ...parsed, createdById: user.id });
    return { id, number };
  });
}

/** Take a build back apart: its parts return to stock and the wages are undone. */
export async function deleteAssemblyAction(id: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await assembly.deleteAssemblyOrder(id, user.id);
  });
}
