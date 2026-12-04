"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { customerSchema, type CustomerInput } from "@/lib/validation/customer";
import * as customersService from "@/server/services/customers.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Not authenticated");
  return session.user;
}

export async function createCustomerAction(input: CustomerInput) {
  const user = await requireUser();
  const parsed = customerSchema.parse(input);
  const customer = await customersService.createCustomer(parsed, user.id);
  revalidatePath("/customers");
  return customer;
}

export async function updateCustomerAction(id: string, input: CustomerInput) {
  await requireUser();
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
  const salesman = await getSalesmanForUser(session.user.id);
  if (!salesman) {
    return { ok: false, message: "Your login is not linked to a salesman record.", reason: "not_linked" };
  }
  const customer = await customersService.createCustomer(
    {
      name: parsed.data.name,
      contactName: parsed.data.contactName,
      phone: parsed.data.phone,
      email: "",
      address: parsed.data.address,
      isActive: true,
      salesmanId: salesman.id,
    },
    session.user.id
  );
  revalidatePath("/salesman/customers");
  revalidatePath("/customers");
  return { ok: true, id: customer.id };
}
