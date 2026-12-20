import { prisma } from "@/lib/prisma";
import { Prisma, JournalSourceType } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { logAudit } from "@/server/services/audit.service";
import { InsufficientStockError } from "@/server/errors";

const INVENTORY_ACCOUNT_CODE = "1200";
const COMMISSION_PAYABLE_CODE = "2280";

function round2(d: Prisma.Decimal): Prisma.Decimal {
  return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

// Assembled (make-to-stock) bikes that can be built, with their recipe.
export async function listAssemblyBikes() {
  return prisma.product.findMany({
    where: { isActive: true, assembled: true },
    orderBy: [{ sku: "asc" }],
    include: { components: { include: { component: true } } },
  });
}

// Preview data for one bike: its recipe, per-unit material cost, available
// build runs (limited by the scarcest component), and the commission rate.
export async function getAssemblyBike(bikeId: string) {
  const bike = await prisma.product.findUnique({
    where: { id: bikeId },
    include: { components: { include: { component: true } } },
  });
  if (!bike || !bike.assembled) return null;

  const parts = bike.components.map((c) => {
    const perBike = new Prisma.Decimal(c.quantity);
    const avgCost = new Prisma.Decimal(c.component.unitCost);
    const onHand = new Prisma.Decimal(c.component.quantityOnHand);
    const maxRuns = perBike.isZero()
      ? null
      : onHand.div(perBike).floor().toNumber();
    return {
      componentId: c.componentId,
      name: c.component.name,
      sku: c.component.sku,
      perBike: perBike.toNumber(),
      avgCost: avgCost.toNumber(),
      onHand: onHand.toNumber(),
      maxRuns,
      lineCost: round2(perBike.times(avgCost)).toNumber(),
    };
  });

  const materialPerBike = parts.reduce((s, p) => s + p.lineCost, 0);
  const maxBuildable = parts.length
    ? Math.min(...parts.map((p) => p.maxRuns ?? Infinity))
    : 0;

  return {
    id: bike.id,
    sku: bike.sku,
    name: bike.name,
    commissionRate: Number(bike.assemblyCommission),
    quantityOnHand: Number(bike.quantityOnHand),
    unitCost: Number(bike.unitCost),
    parts,
    materialPerBike: Math.round(materialPerBike * 100) / 100,
    maxBuildable: Number.isFinite(maxBuildable) ? maxBuildable : 0,
  };
}

async function nextAssemblyNumber(): Promise<string> {
  const last = await prisma.assemblyOrder.findFirst({
    orderBy: { number: "desc" },
    where: { number: { startsWith: "PR-" } },
    select: { number: true },
  });
  const lastSeq = last ? parseInt(last.number.replace("PR-", ""), 10) : 0;
  const next = (Number.isFinite(lastSeq) ? lastSeq : 0) + 1;
  return `PR-${String(next).padStart(4, "0")}`;
}

export type CreateAssemblyInput = {
  bikeId: string;
  quantity: number;
  reworkCount?: number;
  date?: Date;
  note?: string | null;
  createdById: string;
};

// Build assembled bikes: consume the recipe components from stock, add assembly
// labor (commission × passed units), and produce finished bike stock valued at
// material + labor. The material reclass stays inside Inventory (1200) so the
// only GL movement is the capitalized labor, accrued as a commission payable.
export async function createAssemblyOrder(input: CreateAssemblyInput) {
  const quantity = new Prisma.Decimal(input.quantity);
  if (quantity.lessThanOrEqualTo(0)) {
    throw new Error("Quantity must be greater than zero");
  }

  return prisma.$transaction(async (tx) => {
    const bike = await tx.product.findUnique({
      where: { id: input.bikeId },
      include: { components: true },
    });
    if (!bike) throw new Error("Bike not found");
    if (!bike.assembled) {
      throw new Error("This product is not a make-to-stock assembled bike");
    }
    if (bike.components.length === 0) {
      throw new Error("This bike has no bill of materials to assemble from");
    }

    // Consume each component (locked FOR UPDATE), tallying material cost.
    let materialCost = new Prisma.Decimal(0);
    const lineSnapshots: {
      componentId: string;
      quantity: Prisma.Decimal;
      unitCost: Prisma.Decimal;
    }[] = [];

    for (const part of bike.components) {
      const [comp] = await tx.$queryRaw<
        { id: string; name: string; quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
      >(Prisma.sql`SELECT * FROM "Product" WHERE id = ${part.componentId} FOR UPDATE`);
      if (!comp) throw new Error(`Component ${part.componentId} not found`);

      const needed = quantity.times(new Prisma.Decimal(part.quantity));
      const available = new Prisma.Decimal(comp.quantityOnHand);
      if (needed.greaterThan(available)) {
        throw new InsufficientStockError(comp.name, available.toNumber(), needed.toNumber());
      }

      await tx.product.update({
        where: { id: comp.id },
        data: { quantityOnHand: available.minus(needed) },
      });

      const compCost = new Prisma.Decimal(comp.unitCost);
      materialCost = materialCost.plus(needed.times(compCost));
      lineSnapshots.push({ componentId: comp.id, quantity: needed, unitCost: compCost });
    }
    materialCost = round2(materialCost);

    const commissionRate = new Prisma.Decimal(bike.assemblyCommission);
    const laborCost = round2(quantity.times(commissionRate));
    const totalValue = materialCost.plus(laborCost);

    // Produce the finished bikes: weighted-average the new value into stock.
    const [locked] = await tx.$queryRaw<
      { quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
    >(Prisma.sql`SELECT "quantityOnHand", "unitCost" FROM "Product" WHERE id = ${bike.id} FOR UPDATE`);
    const oldQty = new Prisma.Decimal(locked.quantityOnHand);
    const oldCost = new Prisma.Decimal(locked.unitCost);
    const newQty = oldQty.plus(quantity);
    const newCost = newQty.isZero()
      ? oldCost
      : round2(oldQty.times(oldCost).plus(totalValue).div(newQty));

    await tx.product.update({
      where: { id: bike.id },
      data: { quantityOnHand: newQty, unitCost: newCost },
    });

    // Labor is the only GL movement: capitalize into Inventory, accrue the
    // commission payable. (Materials just move between products inside 1200.)
    let journalEntryId: string | null = null;
    if (laborCost.greaterThan(0)) {
      const [inventoryAccount, payableAccount] = await Promise.all([
        tx.account.findUnique({ where: { code: INVENTORY_ACCOUNT_CODE } }),
        tx.account.findUnique({ where: { code: COMMISSION_PAYABLE_CODE } }),
      ]);
      if (!inventoryAccount || !payableAccount) {
        throw new Error(
          "Inventory (1200) or Utang Komisi Perakitan (2280) account is not configured"
        );
      }
      const entry = await createJournalEntry(
        {
          date: input.date ?? new Date(),
          memo: `Perakitan ${bike.sku}: ${quantity.toString()} unit × komisi`,
          sourceType: JournalSourceType.ASSEMBLY,
          createdById: input.createdById,
          lines: [
            { accountId: inventoryAccount.id, debit: laborCost.toNumber(), credit: 0 },
            { accountId: payableAccount.id, debit: 0, credit: laborCost.toNumber() },
          ],
        },
        tx
      );
      journalEntryId = entry.id;
    }

    const number = await nextAssemblyNumber();
    const order = await tx.assemblyOrder.create({
      data: {
        number,
        date: input.date ?? new Date(),
        bikeId: bike.id,
        quantity,
        reworkCount: input.reworkCount ?? 0,
        commissionRate,
        laborCost,
        materialCost,
        note: input.note?.trim() || null,
        journalEntryId,
        createdById: input.createdById,
        lines: {
          create: lineSnapshots.map((l) => ({
            componentId: l.componentId,
            quantity: l.quantity,
            unitCost: l.unitCost,
          })),
        },
      },
    });

    await logAudit(
      "CREATE_ASSEMBLY",
      { number, bike: bike.sku, quantity: quantity.toString(), laborCost: laborCost.toString() },
      input.createdById,
      tx
    );

    return order;
  });
}

export async function listAssemblyOrders(limit = 100) {
  return prisma.assemblyOrder.findMany({
    orderBy: { date: "desc" },
    take: limit,
    include: { bike: { select: { sku: true, name: true } } },
  });
}

export async function getAssemblyOrder(id: string) {
  return prisma.assemblyOrder.findUnique({
    where: { id },
    include: {
      bike: { select: { sku: true, name: true } },
      lines: { include: { component: { select: { sku: true, name: true } } } },
      journalEntry: { include: { lines: { include: { account: true } } } },
      createdBy: { select: { name: true } },
    },
  });
}
