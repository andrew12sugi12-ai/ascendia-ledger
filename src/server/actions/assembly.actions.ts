"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import * as assembly from "@/server/services/assembly.service";
import { assemblyOrderSchema, type AssemblyOrderInput } from "@/lib/validation/assembly";

// Assembly (Perakitan) is done by WAREHOUSE staff; ADMIN can do everything too.
async function requireWarehouse() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "WAREHOUSE" && role !== "ADMIN")) {
    throw new Error("Warehouse access required");
  }
  return session.user;
}

export async function createAssemblyAction(input: AssemblyOrderInput) {
  const user = await requireWarehouse();
  const parsed = assemblyOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  try {
    const order = await assembly.createAssemblyOrder({
      bikeId: parsed.data.bikeId,
      quantity: parsed.data.quantity,
      reworkCount: parsed.data.reworkCount,
      date: parsed.data.date,
      note: parsed.data.note,
      createdById: user.id,
    });
    revalidatePath("/warehouse/assembly");
    revalidatePath("/warehouse");
    revalidatePath("/products");
    return { ok: true as const, id: order.id, number: order.number };
  } catch (err) {
    return { ok: false as const, error: err instanceof Error ? err.message : "Assembly failed" };
  }
}
