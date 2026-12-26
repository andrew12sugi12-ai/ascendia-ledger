import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";
import type { SalesmanInput } from "@/lib/validation/salesman";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";

export async function listSalesmen() {
  return prisma.salesman.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { customers: true } } },
  });
}

/** `alsoId` keeps the salesman of a document being edited, active or not. */
export async function listActiveSalesmen(alsoId?: string | null) {
  return prisma.salesman.findMany({
    where: { OR: [{ isActive: true }, { id: alsoId ?? "" }] },
    orderBy: { name: "asc" },
  });
}

export async function getSalesman(id: string) {
  return prisma.salesman.findUnique({ where: { id } });
}

const salesmanData = (input: SalesmanInput) => ({
  name: input.name.trim(),
  phone: input.phone || null,
  monthlyTarget: new Prisma.Decimal(input.monthlyTarget ?? 0),
  isActive: input.isActive,
  userId: input.userId || null,
});

/** One login belongs to one salesman: it decides whose toko that person sees. */
async function assertLoginFree(userId: string | undefined, salesmanId?: string) {
  if (!userId) return;
  const other = await prisma.salesman.findUnique({ where: { userId } });
  if (other && other.id !== salesmanId) {
    throw new UserError(
      `This login is already linked to ${other.name}.`,
      `Login ini sudah terhubung ke ${other.name}.`
    );
  }
}

export async function createSalesman(input: SalesmanInput) {
  await assertLoginFree(input.userId);
  return prisma.salesman.create({ data: salesmanData(input) });
}

export async function updateSalesman(id: string, input: SalesmanInput) {
  await assertLoginFree(input.userId, id);
  return prisma.salesman.update({ where: { id }, data: salesmanData(input) });
}

// The Salesman record linked to a login account (if any).
export async function getSalesmanForUser(userId: string) {
  return prisma.salesman.findUnique({ where: { userId } });
}

// Returns the Salesman record linked to this login, provisioning one if needed
// so a SALESMAN user can add toko without an admin wiring up the link first.
// Reuses an existing unlinked salesman of the same name before creating a new one.
export async function getOrCreateSalesmanForUser(userId: string, fallbackName: string) {
  const existing = await prisma.salesman.findUnique({ where: { userId } });
  if (existing) return existing;

  const name = fallbackName.trim() || "Salesman";
  const unlinkedSameName = await prisma.salesman.findFirst({
    where: { userId: null, name },
  });
  if (unlinkedSameName) {
    return prisma.salesman.update({
      where: { id: unlinkedSameName.id },
      data: { userId },
    });
  }

  return prisma.salesman.create({
    data: { name, userId, isActive: true },
  });
}

/** Salesman logins, for linking to a salesman. `alsoId` keeps the one linked now. */
export async function listSalesmanLoginUsers(alsoId?: string | null) {
  return prisma.user.findMany({
    where: { OR: [{ role: "SALESMAN", isActive: true }, { id: alsoId ?? "" }] },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
}

export async function deleteSalesman(id: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const salesman = await tx.salesman.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { sales: true, customers: true } } },
    });
    // Deleting the record would erase who made these sales.
    if (salesman._count.sales > 0) {
      throw new UserError(
        "This salesman has sales on record and can't be deleted. Set them to Inactive instead.",
        "Salesman ini sudah punya penjualan, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif."
      );
    }
    await tx.customer.updateMany({ where: { salesmanId: id }, data: { salesmanId: null } });
    await tx.salesman.delete({ where: { id } });
    await logAudit(
      "DELETE_SALESMAN",
      { salesmanId: id, name: salesman.name, customers: salesman._count.customers },
      userId,
      tx
    );
  });
}
