import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry, postStockDifference } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";
import {
  openStock,
  round2,
  saveStock,
  splitAmount,
  type StockBook,
} from "@/server/services/stock.service";

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export type LandedCostInput = {
  purchaseId: string;
  // The purchase lines the import costs apply to.
  selectedLineIds: string[];
  // The FOB->CIF->Nilai Impor cost stack, all in IDR. freight + insurance turn
  // the supplier's FOB price into CIF; bea masuk is added on top to reach Nilai
  // Impor. All three are real costs of the goods, so they are allocated into
  // inventory (and COGS for units already sold), exactly like any landed cost.
  freight?: number; // ocean/air freight-in
  insurance?: number; // cargo insurance
  beaMasuk?: number; // import duty (by HS code)
  // Import VAT (PPN Impor) from the PIB, in IDR. NOT a cost: it is claimable
  // input VAT, posted to PPN Masukan (1300), and does not touch inventory.
  ppnImpor?: number;
  offsetAccountId: string; // where the cost is owed/paid from (payable or cash)
  date: Date;
  reference?: string | null;
  memo?: string | null;
  createdById: string;
};

/**
 * Spread an import cost over the chosen goods in proportion to what they cost (by
 * quantity when they were free). The share of units still on the shelf raises the
 * value of the stock; the share of units already sold is HPP.
 */
export function allocateLandedCost(
  lines: { productId: string; quantity: Decimal; lineTotal: Decimal }[],
  onHandOf: (productId: string) => Decimal,
  total: Decimal
) {
  // A product may be on several lines; its stock can only be counted once.
  const goods = new Map<string, { quantity: Decimal; value: Decimal }>();
  for (const l of lines) {
    const now = goods.get(l.productId) ?? { quantity: ZERO, value: ZERO };
    goods.set(l.productId, {
      quantity: now.quantity.plus(l.quantity),
      value: now.value.plus(l.lineTotal),
    });
  }
  const list = [...goods].map(([productId, g]) => ({ productId, ...g }));
  const free = list.every((g) => g.value.isZero());
  const shares = splitAmount(
    total,
    list.map((g) => (free ? g.quantity : g.value))
  );
  return list.map((g, i) => {
    const onHand = D.max(onHandOf(g.productId), 0);
    const toInventory = round2(shares[i].times(D.min(onHand.div(g.quantity), 1)));
    return { ...g, onHand, allocated: shares[i], toInventory, toCOGS: shares[i].minus(toInventory) };
  });
}

function pickLines<T extends { id: string }>(lines: T[], selectedLineIds: string[]): T[] {
  const selected = lines.filter((l) => selectedLineIds.includes(l.id));
  if (selected.length === 0) {
    throw new UserError(
      "Select at least one product the import costs apply to",
      "Pilih minimal satu produk yang kena biaya impor ini"
    );
  }
  return selected;
}

/** What recording this cost would do, without writing anything. */
export async function previewLandedCost(input: {
  purchaseId: string;
  selectedLineIds: string[];
  totalCost: number;
}) {
  const purchase = await prisma.purchase.findUniqueOrThrow({
    where: { id: input.purchaseId },
    include: { lines: { orderBy: { id: "asc" }, include: { product: true } } },
  });
  const selected = pickLines(purchase.lines, input.selectedLineIds);
  const products = new Map(selected.map((l) => [l.productId, l.product]));
  const total = round2(new D(input.totalCost));
  const parts = allocateLandedCost(selected, (id) => products.get(id)!.quantityOnHand, total);

  const rows = parts.map((p) => {
    const product = products.get(p.productId)!;
    const raised = p.onHand.greaterThan(0)
      ? round2(product.unitCost.plus(p.toInventory.div(p.onHand)))
      : product.unitCost;
    return {
      productId: p.productId,
      sku: product.sku,
      name: product.name,
      lineValue: p.value.toNumber(),
      allocated: p.allocated.toNumber(),
      purchasedQty: p.quantity.toNumber(),
      onHand: p.onHand.toNumber(),
      toInventory: p.toInventory.toNumber(),
      toCOGS: p.toCOGS.toNumber(),
      oldUnitCost: product.unitCost.toNumber(),
      newUnitCost: raised.toNumber(),
    };
  });
  const sum = (pick: (p: (typeof parts)[number]) => Decimal) =>
    parts.reduce((s, p) => s.plus(pick(p)), ZERO).toNumber();
  return {
    rows,
    total: total.toNumber(),
    totalToInventory: sum((p) => p.toInventory),
    totalToCOGS: sum((p) => p.toCOGS),
  };
}

const AUDIT_ACTION = "RECORD_LANDED_COST";

/** How a cost was spread, kept in the audit log so that it can be undone exactly. */
type Allocation = {
  productId: string;
  toInventory: Decimal;
  /** Units on the shelf that shared `toInventory`. */
  onHand: Decimal;
};

export async function recordLandedCost(input: LandedCostInput) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Purchase", input.purchaseId);
    const purchase = await tx.purchase.findUniqueOrThrow({
      where: { id: input.purchaseId },
      include: { lines: { orderBy: { id: "asc" } }, supplier: { select: { name: true } } },
    });

    const amount = (n: number | undefined) => round2(new D(n ?? 0));
    const freight = amount(input.freight);
    const insurance = amount(input.insurance);
    const beaMasuk = amount(input.beaMasuk);
    const ppnImpor = amount(input.ppnImpor);
    if ([freight, insurance, beaMasuk, ppnImpor].some((a) => a.isNegative())) {
      throw new UserError("Amount cannot be negative", "Jumlah tidak boleh minus");
    }
    // Freight, insurance and bea masuk are costs of the goods; PPN Impor is not.
    const total = freight.plus(insurance).plus(beaMasuk);
    if (total.plus(ppnImpor).isZero()) {
      throw new UserError(
        "Enter an import cost or PPN Impor amount greater than zero",
        "Isi biaya impor atau PPN Impor lebih dari nol"
      );
    }

    let parts: ReturnType<typeof allocateLandedCost> = [];
    let toInventory = ZERO;
    if (total.greaterThan(0)) {
      const selected = pickLines(purchase.lines, input.selectedLineIds);
      const stock = await openStock(
        tx,
        selected.map((l) => l.productId)
      );
      parts = allocateLandedCost(selected, (id) => stock.row(id).quantityOnHand, total);
      for (const p of parts) toInventory = toInventory.plus(stock.revalue(p.productId, p.toInventory));
      await saveStock(tx, stock);
    }
    const toCOGS = total.minus(toInventory);

    const account = await postingAccounts(tx);
    const entry = await createJournalEntry(
      {
        date: input.date,
        memo:
          input.memo?.trim() || `Biaya impor / PPN Impor — ${purchase.reference ?? purchase.id}`,
        reference: input.reference,
        sourceType: JournalSourceType.LANDED_COST,
        createdById: input.createdById,
        lines: [
          {
            accountId: account("inventory"),
            debit: toInventory.toNumber(),
            credit: 0,
            description: "Tambahan biaya persediaan",
          },
          {
            accountId: account("cogs"),
            debit: toCOGS.toNumber(),
            credit: 0,
            description: "Tambahan HPP (unit terjual)",
          },
          // Claimable import VAT: an asset, not a cost.
          {
            accountId: account("ppnIn"),
            debit: ppnImpor.toNumber(),
            credit: 0,
            description: "PPN Masukan (PPN Impor)",
          },
          {
            accountId: input.offsetAccountId,
            debit: 0,
            credit: total.plus(ppnImpor).toNumber(),
            description:
              input.memo?.trim() || "Biaya impor (freight/asuransi/bea masuk) + PPN Impor",
          },
        ],
      },
      tx
    );
    const landedCost = await tx.landedCost.create({
      data: {
        purchaseId: purchase.id,
        date: input.date,
        reference: input.reference?.trim() || null,
        freight,
        insurance,
        beaMasuk,
        ppnImpor,
        toInventory,
        toCOGS,
        journalEntryId: entry.id,
        createdById: input.createdById,
      },
    });
    await logAudit(
      AUDIT_ACTION,
      {
        landedCostId: landedCost.id,
        purchaseId: purchase.id,
        supplier: purchase.supplier.name,
        reference: purchase.reference,
        amount: total.plus(ppnImpor),
        allocations: parts.map((p) => ({
          productId: p.productId,
          toInventory: p.toInventory,
          onHand: p.onHand,
        })),
      },
      input.createdById,
      tx
    );
    return { journalEntryId: entry.id };
  });
}

type CostedPurchase = {
  lines: { productId: string; quantity: Decimal; lineTotal: Decimal }[];
};

async function allocationsOf(
  tx: Tx,
  purchase: CostedPurchase,
  cost: { id: string; toInventory: Decimal }
): Promise<Allocation[]> {
  const log = await tx.auditLog.findFirst({
    where: { action: AUDIT_ACTION, detail: { contains: cost.id } },
  });
  if (log) {
    const { allocations } = JSON.parse(log.detail) as {
      allocations: Record<keyof Allocation, string>[];
    };
    return allocations.map((a) => ({
      productId: a.productId,
      toInventory: new D(a.toInventory),
      onHand: new D(a.onHand),
    }));
  }
  // Recorded before this was kept: assume it was spread over the whole purchase.
  return allocateLandedCost(purchase.lines, () => ZERO, cost.toInventory).map((p) => ({
    productId: p.productId,
    toInventory: p.allocated,
    onHand: p.quantity,
  }));
}

/**
 * Take the value that import costs added back out of the stock. Units sold since
 * then took their share with them. Returns the value that really left.
 */
export async function takeBackLandedCosts(
  tx: Tx,
  stock: StockBook,
  purchase: CostedPurchase,
  costs: { id: string; toInventory: Decimal }[]
): Promise<Decimal> {
  let left = ZERO;
  for (const cost of costs) {
    if (cost.toInventory.isZero()) continue;
    for (const a of await allocationsOf(tx, purchase, cost)) {
      if (a.onHand.lessThanOrEqualTo(0)) continue;
      const still = D.min(D.max(stock.row(a.productId).quantityOnHand, 0).div(a.onHand), 1);
      left = left.minus(stock.revalue(a.productId, round2(a.toInventory.times(still)).negated()));
    }
  }
  return left;
}

/** Remove an import cost that was entered wrongly. */
export async function deleteLandedCost(landedCostId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const { purchaseId } = await tx.landedCost.findUniqueOrThrow({
      where: { id: landedCostId },
      select: { purchaseId: true },
    });
    await lockRow(tx, "Purchase", purchaseId);
    const cost = await tx.landedCost.findUniqueOrThrow({
      where: { id: landedCostId },
      include: {
        journalEntry: { select: { date: true } },
        purchase: { include: { lines: true, supplier: { select: { name: true } } } },
      },
    });
    const { purchase } = cost;
    await assertPeriodOpen([cost.date, cost.journalEntry.date], userId, tx);

    const stock = await openStock(
      tx,
      purchase.lines.map((l) => l.productId)
    );
    const leftStock = await takeBackLandedCosts(tx, stock, purchase, [cost]);
    await saveStock(tx, stock);
    await tx.landedCost.delete({ where: { id: landedCostId } });
    await tx.journalEntry.delete({ where: { id: cost.journalEntryId } });
    await postStockDifference(
      {
        booked: cost.toInventory,
        leftStock,
        memo: `Hapus biaya impor ${purchase.reference ?? purchase.supplier.name}: selisih nilai stok`,
        userId,
      },
      tx
    );
    await logAudit(
      "DELETE_LANDED_COST",
      {
        landedCostId,
        purchaseId,
        supplier: purchase.supplier.name,
        reference: purchase.reference,
        date: cost.date,
        amount: cost.toInventory.plus(cost.toCOGS).plus(cost.ppnImpor),
      },
      userId,
      tx
    );
  });
}
