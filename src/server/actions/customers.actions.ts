"use server";

import {
  customerSchema,
  myCustomerSchema,
  type CustomerInput,
  type MyCustomerInput,
} from "@/lib/validation/customer";
import { mutate, requireAccounting, requireAdmin, requireRole } from "@/server/action";
import * as customers from "@/server/services/customers.service";
import { getOrCreateSalesmanForUser } from "@/server/services/salesmen.service";

// The full customer form carries the credit limit and terms, which only the
// bookkeeper and admin may set. Salesmen use createMyCustomerAction instead.
export async function createCustomerAction(input: CustomerInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await customers.createCustomer(customerSchema.parse(input), user.id);
    return { id };
  });
}

export async function updateCustomerAction(id: string, input: CustomerInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await customers.updateCustomer(id, customerSchema.parse(input), user.id);
    return { id };
  });
}

export async function deleteCustomerAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await customers.deleteCustomer(id, admin.id);
  });
}

/** A salesman adds a toko of their own, without a credit limit or terms. */
export async function createMyCustomerAction(input: MyCustomerInput) {
  return mutate(async () => {
    const user = await requireRole("SALESMAN", "ADMIN");
    const parsed = myCustomerSchema.parse(input);
    // Works even when no admin has linked this login to a salesman yet.
    const salesman = await getOrCreateSalesmanForUser(user.id, user.name ?? "");
    const { id } = await customers.createCustomer(
      { ...parsed, isActive: true, salesmanId: salesman.id },
      user.id
    );
    return { id };
  });
}
