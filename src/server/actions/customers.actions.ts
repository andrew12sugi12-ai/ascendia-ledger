"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { customerSchema, type CustomerInput } from "@/lib/validation/customer";
import * as customersService from "@/server/services/customers.service";
import { getOrCreateSalesmanForUser } from "@/server/services/salesmen.service";

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Not authenticated");
  return session.user;
}

// The full customer form carries the credit limit and terms, which only the
// bookkeeper and admin may set. Salesmen use createMyCustomerAction instead.
async function requireBookkeeper() {
  const user = await requireUser();
  if (user.role !== "ADMIN" && user.role !== "BOOKKEEPER") {
    throw new Error("Not authorized");
  }
  return user;
}

export async function createCustomerAction(input: CustomerInput) {
  const user = await requireBookkeeper();
  const parsed = customerSchema.parse(input);
  const customer = await customersService.createCustomer(parsed, user.id);
  revalidatePath("/customers");
  return customer;
}

export async function updateCustomerAction(id: string, input: CustomerInput) {
  await requireBookkeeper();
  const parsed = customerSchema.parse(input);
  const customer = await customersService.updateCustomer(id, parsed);
  revalidatePath("/customers");
  return customer;
}

const myCustomerSchema = z.object({
  name: z.string().min(1, "Name is required").max(160),
  contactName: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  province: z.string().optional(),
  city: z.string().optional(),
});

export type MyCustomerResult =
  | { ok: true; id: string }
  | { ok: false; message: string; reason?: "not_linked" };

// A salesman adds a new toko, auto-assigned to themselves.
export async function createMyCustomerAction(
  input: z.infer<typeof myCustomerSchema>
): Promise<MyCustomerResult> {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "SALESMAN" && role !== "ADMIN")) {
    return { ok: false, message: "Not authorized" };
  }
  const parsed = myCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid customer" };
  }
  // Link (or provision) this login's salesman record so adding a toko works
  // without an admin wiring up the link first. Credit limit stays at the default
  // 0 — only the bookkeeper/admin sets it later.
  const salesman = await getOrCreateSalesmanForUser(
    session.user.id,
    session.user.name ?? ""
  );
  const customer = await customersService.createCustomer(
    {
      name: parsed.data.name,
      contactName: parsed.data.contactName,
      phone: parsed.data.phone,
      email: "",
      address: parsed.data.address,
      province: parsed.data.province,
      city: parsed.data.city,
      isActive: true,
      salesmanId: salesman.id,
    },
    session.user.id
  );
  revalidatePath("/salesman/customers");
  revalidatePath("/customers");
  return { ok: true, id: customer.id };
}
