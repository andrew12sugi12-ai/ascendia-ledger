import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";
import type { SalesmanInput } from "@/lib/validation/salesman";

export async function listSalesmen() {
  return prisma.salesman.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { customers: true } } },
  });
}

export async function listActiveSalesmen() {
  return prisma.salesman.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" },
  });
}

export async function getSalesman(id: string) {
  return prisma.salesman.findUnique({ where: { id } });
}

export async function createSalesman(input: SalesmanInput) {
  return prisma.salesman.create({
    data: {
      name: input.name,
      phone: input.phone || null,
      monthlyTarget: new Prisma.Decimal(input.monthlyTarget ?? 0),
      isActive: input.isActive,
      userId: input.userId || null,
    },
  });
}

export async function updateSalesman(id: string, input: SalesmanInput) {
  return prisma.salesman.update({
    where: { id },
    data: {
      name: input.name,
      phone: input.phone || null,
      monthlyTarget: new Prisma.Decimal(input.monthlyTarget ?? 0),
      isActive: input.isActive,
      userId: input.userId || null,
    },
  });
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

// SALESMAN-role login accounts, for linking to a Salesman record.
export async function listSalesmanLoginUsers() {
  return prisma.user.findMany({
    where: { role: "SALESMAN", isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  });
}

export async function deleteSalesman(id: string) {
  // Detach any toko still pointing at this salesman, then remove the record.
  await prisma.$transaction([
    prisma.customer.updateMany({ where: { salesmanId: id }, data: { salesmanId: null } }),
    prisma.salesman.delete({ where: { id } }),
  ]);
}
