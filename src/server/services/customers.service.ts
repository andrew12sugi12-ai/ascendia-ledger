import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";
import { normalizeNpwp } from "@/lib/company";
import type { CustomerInput } from "@/lib/validation/customer";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { lockRow } from "@/server/services/locks";
import {
  changeOpeningBalance,
  postOpeningBalance,
  reverseOpeningBalance,
} from "@/server/services/opening-balance.service";

/** `alsoId` keeps the customer of a document being edited, active or not. */
export async function listActiveCustomers(alsoId?: string | null) {
  return prisma.customer.findMany({
    where: { OR: [{ isActive: true }, { id: alsoId ?? "" }] },
    orderBy: { name: "asc" },
  });
}

export async function getCustomer(id: string) {
  return prisma.customer.findUnique({ where: { id } });
}

const customerData = (input: CustomerInput) => ({
  name: input.name.trim(),
  contactName: input.contactName,
  phone: input.phone,
  email: input.email,
  address: input.address,
  province: input.province,
  city: input.city,
  npwp: normalizeNpwp(input.npwp),
  isActive: input.isActive,
  creditLimit: new Prisma.Decimal(input.creditLimit ?? 0),
  termDays: input.termDays ?? 0,
  cashOnly: input.cashOnly ?? false,
  salesmanId: input.salesmanId || null,
});

export async function createCustomer(input: CustomerInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: { ...customerData(input), openingBalance: input.openingBalance ?? 0 },
    });
    await postOpeningBalance(
      tx,
      { kind: "customer", name: customer.name, amount: customer.openingBalance },
      userId
    );
    return customer;
  });
}

export async function updateCustomer(id: string, input: CustomerInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Customer", id);
    const before = await tx.customer.findUniqueOrThrow({ where: { id } });
    const customer = await tx.customer.update({
      where: { id },
      data: {
        ...customerData(input),
        openingBalance: input.openingBalance ?? before.openingBalance,
      },
    });
    await changeOpeningBalance(
      tx,
      "customer",
      { name: before.name, amount: before.openingBalance },
      { name: customer.name, amount: customer.openingBalance },
      userId
    );
    // Who raised a credit limit, and when, is worth knowing later.
    const changed = (["openingBalance", "creditLimit", "termDays", "cashOnly"] as const).filter(
      (key) => String(before[key]) !== String(customer[key])
    );
    if (changed.length > 0) {
      await logAudit(
        "UPDATE_CUSTOMER",
        {
          customerId: id,
          name: customer.name,
          before: Object.fromEntries(changed.map((key) => [key, before[key]])),
          after: Object.fromEntries(changed.map((key) => [key, customer[key]])),
        },
        userId,
        tx
      );
    }
    return customer;
  });
}

export async function deleteCustomer(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Customer", id);
    const customer = await tx.customer.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { sales: true, payments: true, rebates: true } } },
    });
    const { sales, payments, rebates } = customer._count;
    if (sales + payments + rebates > 0) {
      throw new UserError(
        "This customer has sales, payments or rebates and can't be deleted. Set it to Inactive instead.",
        "Pelanggan ini sudah punya penjualan, pembayaran, atau rabat, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif."
      );
    }
    await reverseOpeningBalance(
      tx,
      { kind: "customer", name: customer.name, amount: customer.openingBalance },
      userId
    );
    await tx.customer.delete({ where: { id } });
    await logAudit(
      "DELETE_CUSTOMER",
      { customerId: id, name: customer.name, openingBalance: customer.openingBalance },
      userId,
      tx
    );
  });
}
