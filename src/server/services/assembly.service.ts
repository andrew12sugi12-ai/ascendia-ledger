import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { postIfWorth, postStockDifference } from "@/server/services/journal.service";
import { lockRow, nextNumber } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";
import { sumOf, unitCostOf } from "@/server/services/sales.service";
import { openStock, round2, saveStock, splitAmount } from "@/server/services/stock.service";

const D = Prisma.Decimal;
type Tx = Prisma.TransactionClient;

// Assembled (make-to-stock) bikes that can be built, with their recipe.
export async function listAssemblyBikes() {
  return prisma.product.findMany({
    where: { isActive: true, assembled: true },
    orderBy: [{ sku: "asc" }],
    include: { components: { include: { component: true } } },
  });
}

// Preview data for one bike: its recipe, per-unit material cost, how many can be
// built from the scarcest part, and the commission rate. Parts promised to
// orders that wait for approval are not free to build with.
export async function getAssemblyBike(bikeId: string) {
  const bike = await prisma.product.findUnique({
    where: { id: bikeId },
    include: { components: { orderBy: { id: "asc" }, include: { component: true } } },
  });
  if (!bike || !bike.assembled) return null;

  const parts = bike.components.map((c) => {
    const free = D.max(c.component.quantityOnHand.minus(c.component.reservedQty), 0);
    return {
      componentId: c.componentId,
      name: c.component.name,
      sku: c.component.sku,
      perBike: c.quantity.toNumber(),
      avgCost: c.component.unitCost.toNumber(),
      onHand: free.toNumber(),
      maxRuns: c.quantity.isZero() ? null : free.div(c.quantity).floor().toNumber(),
      lineCost: round2(c.quantity.times(c.component.unitCost)).toNumber(),
    };
  });

  const materialPerBike = parts.reduce((s, p) => s + p.lineCost, 0);
  const maxBuildable = parts.length ? Math.min(...parts.map((p) => p.maxRuns ?? Infinity)) : 0;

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

export type CreateAssemblyInput = {
  bikeId: string;
  quantity: number;
  reworkCount?: number;
  date: Date;
  note?: string | null;
  createdById: string;
};

const readBike = (tx: Tx, id: string) =>
  tx.product.findUnique({
    where: { id },
    include: { components: { orderBy: { componentId: "asc" } } },
  });

const recipeOf = (bike: NonNullable<Awaited<ReturnType<typeof readBike>>>) =>
  JSON.stringify([bike.assembled, bike.components.map((c) => [c.componentId, c.quantity])]);

// Build assembled bikes: consume the recipe components from stock, add assembly
// labor (commission × passed units), and produce finished bike stock valued at
// material + labor. The material reclass stays inside Inventory (1200) so the
// only GL movement is the capitalized labor, accrued as a commission payable.
export async function createAssemblyOrder(input: CreateAssemblyInput) {
  const quantity = new D(input.quantity);
  const { date } = input;

  return prisma.$transaction(async (tx) => {
    await assertPeriodOpen(date, input.createdById, tx);
    const bike = await readBike(tx, input.bikeId);
    if (!bike?.assembled) {
      throw new UserError(
        "This product is not a bike that is assembled in advance.",
        "Produk ini bukan sepeda yang dirakit untuk stok."
      );
    }
    if (bike.components.length === 0) {
      throw new UserError(
        "This bike has no parts list to assemble from.",
        "Sepeda ini belum punya daftar komponen untuk dirakit."
      );
    }
    const stock = await openStock(tx, [bike.id, ...bike.components.map((c) => c.componentId)]);
    // Someone may have saved another recipe while we waited for the stock.
    const now = await readBike(tx, bike.id);
    if (!now || recipeOf(now) !== recipeOf(bike)) {
      throw new UserError(
        "The parts list of this bike was just changed. Please try again.",
        "Daftar komponen sepeda ini baru saja diubah. Silakan coba lagi."
      );
    }

    const used = bike.components.map((part) => {
      const needed = quantity.times(part.quantity);
      const cost = stock.take(part.componentId, needed);
      return { componentId: part.componentId, quantity: needed, cost };
    });
    const materialCost = sumOf(used.map((u) => u.cost));
    const commissionRate = bike.assemblyCommission;
    const laborCost = round2(quantity.times(commissionRate));
    stock.add(bike.id, quantity, materialCost.plus(laborCost));
    await saveStock(tx, stock);

    // Labor is the only GL movement: capitalize into Inventory, accrue the
    // commission payable. (Materials just move between products inside 1200.)
    const account = await postingAccounts(tx);
    const journalEntryId = await postIfWorth(
      {
        date,
        memo: `Perakitan ${bike.sku}: ${quantity.toString()} unit × komisi`,
        sourceType: JournalSourceType.ASSEMBLY,
        createdById: input.createdById,
        lines: [
          { accountId: account("inventory"), debit: laborCost.toNumber(), credit: 0 },
          { accountId: account("commissionPayable"), debit: 0, credit: laborCost.toNumber() },
        ],
      },
      tx
    );

    const number = await nextNumber(tx, "AssemblyOrder", "PR-");
    const order = await tx.assemblyOrder.create({
      data: {
        number,
        date,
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
          create: used.map((u) => ({
            componentId: u.componentId,
            quantity: u.quantity,
            unitCost: unitCostOf(u.cost, u.quantity),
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

/** Undo a build: the finished bikes leave the stock and their parts come back. */
export async function deleteAssemblyOrder(orderId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "AssemblyOrder", orderId);
    const order = await tx.assemblyOrder.findUniqueOrThrow({
      where: { id: orderId },
      include: { lines: { orderBy: { id: "asc" } }, bike: { select: { sku: true } } },
    });
    await assertPeriodOpen(order.date, userId, tx);

    const stock = await openStock(tx, [order.bikeId, ...order.lines.map((l) => l.componentId)]);
    const booked = order.materialCost.plus(order.laborCost);
    const leftStock = stock.remove(order.bikeId, order.quantity, booked);
    const costs = splitAmount(
      order.materialCost,
      order.lines.map((l) => l.quantity.times(l.unitCost))
    );
    order.lines.forEach((l, i) => stock.add(l.componentId, l.quantity, costs[i]));
    await saveStock(tx, stock);

    await tx.assemblyOrder.delete({ where: { id: orderId } });
    if (order.journalEntryId) {
      await tx.journalEntry.delete({ where: { id: order.journalEntryId } });
    }
    await postStockDifference(
      { booked, leftStock, memo: `Batal perakitan ${order.number}: selisih nilai stok`, userId },
      tx
    );
    await logAudit(
      "DELETE_ASSEMBLY",
      {
        number: order.number,
        bike: order.bike.sku,
        quantity: order.quantity,
        date: order.date,
        materialCost: order.materialCost,
        laborCost: order.laborCost,
      },
      userId,
      tx
    );
  });
}

export async function listAssemblyOrders(limit = 100) {
  return prisma.assemblyOrder.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: limit,
    include: { bike: { select: { sku: true, name: true } } },
  });
}

