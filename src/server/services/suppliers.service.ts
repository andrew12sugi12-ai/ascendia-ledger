import { prisma } from "@/lib/prisma";
import { normalizeNpwp } from "@/lib/company";
import type { SupplierInput } from "@/lib/validation/supplier";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { lockRow } from "@/server/services/locks";
import {
  changeOpeningBalance,
  postOpeningBalance,
  reverseOpeningBalance,
} from "@/server/services/opening-balance.service";

/** `alsoId` keeps the supplier of a document being edited, active or not. */
export async function listActiveSuppliers(alsoId?: string | null) {
  return prisma.supplier.findMany({
    where: { OR: [{ isActive: true }, { id: alsoId ?? "" }] },
    orderBy: { name: "asc" },
  });
}

export async function getSupplier(id: string) {
  return prisma.supplier.findUnique({ where: { id } });
}

const supplierData = (input: SupplierInput) => ({
  name: input.name.trim(),
  contactName: input.contactName,
  phone: input.phone,
  email: input.email,
  address: input.address,
  npwp: normalizeNpwp(input.npwp),
  isActive: input.isActive,
  leadDays: input.leadDays ?? null,
});

export async function createSupplier(input: SupplierInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const supplier = await tx.supplier.create({
      data: { ...supplierData(input), openingBalance: input.openingBalance ?? 0 },
    });
    await postOpeningBalance(
      tx,
      { kind: "supplier", name: supplier.name, amount: supplier.openingBalance },
      userId
    );
    return supplier;
  });
}

export async function updateSupplier(id: string, input: SupplierInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Supplier", id);
    const before = await tx.supplier.findUniqueOrThrow({ where: { id } });
    const supplier = await tx.supplier.update({
      where: { id },
      data: {
        ...supplierData(input),
        openingBalance: input.openingBalance ?? before.openingBalance,
      },
    });
    await changeOpeningBalance(
      tx,
      "supplier",
      { name: before.name, amount: before.openingBalance },
      { name: supplier.name, amount: supplier.openingBalance },
      userId
    );
    if (!before.openingBalance.equals(supplier.openingBalance)) {
      await logAudit(
        "UPDATE_SUPPLIER",
        {
          supplierId: id,
          name: supplier.name,
          before: { openingBalance: before.openingBalance },
          after: { openingBalance: supplier.openingBalance },
        },
        userId,
        tx
      );
    }
    return supplier;
  });
}

export async function deleteSupplier(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Supplier", id);
    const supplier = await tx.supplier.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { purchases: true, payments: true, purchaseOrders: true } } },
    });
    if (Object.values(supplier._count).some((n) => n > 0)) {
      throw new UserError(
        "This supplier has orders, purchases or payments and can't be deleted. Set it to Inactive instead.",
        "Pemasok ini sudah punya pesanan, pembelian, atau pembayaran, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif."
      );
    }
    await reverseOpeningBalance(
      tx,
      { kind: "supplier", name: supplier.name, amount: supplier.openingBalance },
      userId
    );
    await tx.supplier.delete({ where: { id } });
    await logAudit(
      "DELETE_SUPPLIER",
      { supplierId: id, name: supplier.name, openingBalance: supplier.openingBalance },
      userId,
      tx
    );
  });
}
