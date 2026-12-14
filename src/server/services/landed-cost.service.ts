import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { PPN_ACCOUNTS } from "@/lib/company";

const INVENTORY_ACCOUNT_CODE = "1200";
const COGS_ACCOUNT_CODE = "5000";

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

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

/**
 * Preview the allocation without writing anything. Spreads `totalCost` across
 * the selected purchase lines in proportion to each line's purchase value, then
 * splits each line's share between COGS (units already sold) and Inventory
 * (units still on hand, which also get their unit cost raised).
 */
export async function previewLandedCost(input: {
  purchaseId: string;
  selectedLineIds: string[];
  totalCost: number;
}) {
  const purchase = await prisma.purchase.findUniqueOrThrow({
    where: { id: input.purchaseId },
    include: { lines: { include: { product: true } } },
  });

  const selected = purchase.lines.filter((l) => input.selectedLineIds.includes(l.id));
  if (selected.length === 0) {
    throw new Error("Select at least one product the cost applies to");
  }

  const totalValue = selected.reduce((s, l) => s + Number(l.lineTotal), 0);
  if (totalValue <= 0) {
    throw new Error("Selected products have no value to allocate against");
  }

  const total = round2(input.totalCost);
  let allocatedSoFar = 0;

  const rows = selected.map((line, idx) => {
    const lineValue = Number(line.lineTotal);
    // Last line absorbs the rounding remainder so the parts sum exactly to total.
    const allocated =
      idx === selected.length - 1
        ? round2(total - allocatedSoFar)
        : round2((total * lineValue) / totalValue);
    allocatedSoFar += allocated;

    const purchasedQty = Number(line.quantity);
    const onHand = Number(line.product.quantityOnHand);
    // Fraction of this shipment's units assumed still in stock (capped at 1).
    const unsoldFraction = purchasedQty > 0 ? Math.min(1, onHand / purchasedQty) : 0;
    const toInventory = round2(allocated * unsoldFraction);
    const toCOGS = round2(allocated - toInventory);
    const oldUnitCost = Number(line.product.unitCost);
    const newUnitCost =
      onHand > 0 && toInventory > 0 ? round2((onHand * oldUnitCost + toInventory) / onHand) : oldUnitCost;

    return {
      purchaseLineId: line.id,
      productId: line.productId,
      sku: line.product.sku,
      name: line.product.name,
      lineValue,
      allocated,
      purchasedQty,
      onHand,
      toInventory,
      toCOGS,
      oldUnitCost,
      newUnitCost,
    };
  });

  const totalToInventory = round2(rows.reduce((s, r) => s + r.toInventory, 0));
  const totalToCOGS = round2(rows.reduce((s, r) => s + r.toCOGS, 0));

  return { rows, total, totalToInventory, totalToCOGS };
}

export async function recordLandedCost(input: LandedCostInput) {
  return prisma.$transaction(async (tx) => {
    const purchase = await tx.purchase.findUniqueOrThrow({
      where: { id: input.purchaseId },
      include: { lines: { include: { product: true } } },
    });

    const selected = purchase.lines.filter((l) => input.selectedLineIds.includes(l.id));
    const totalValue = selected.reduce((s, l) => s + Number(l.lineTotal), 0);

    const freight = round2(input.freight ?? 0);
    const insurance = round2(input.insurance ?? 0);
    const beaMasuk = round2(input.beaMasuk ?? 0);
    const ppnImpor = round2(input.ppnImpor ?? 0);
    if (freight < 0 || insurance < 0 || beaMasuk < 0 || ppnImpor < 0) {
      throw new Error("Amounts cannot be negative");
    }
    // All of freight + insurance + bea masuk are costs of the goods and get
    // allocated into inventory/COGS; PPN Impor is handled separately.
    const total = round2(freight + insurance + beaMasuk);
    if (total + ppnImpor <= 0) throw new Error("Enter an import cost or PPN Impor amount greater than zero");
    // The allocatable costs need products to allocate against; PPN Impor does not.
    if (total > 0) {
      if (selected.length === 0) throw new Error("Select at least one product the cost applies to");
      if (totalValue <= 0) throw new Error("Selected products have no value to allocate against");
    }

    const [inventoryAccount, cogsAccount, offsetAccount, ppnAccount] = await Promise.all([
      tx.account.findUnique({ where: { code: INVENTORY_ACCOUNT_CODE } }),
      tx.account.findUnique({ where: { code: COGS_ACCOUNT_CODE } }),
      tx.account.findUnique({ where: { id: input.offsetAccountId } }),
      ppnImpor > 0 ? tx.account.findUnique({ where: { code: PPN_ACCOUNTS.masukan } }) : Promise.resolve(null),
    ]);
    if (!inventoryAccount || !cogsAccount) {
      throw new Error("Inventory (1200) or COGS (5000) account is not configured");
    }
    if (!offsetAccount) throw new Error("Offset account not found");
    if (ppnImpor > 0 && !ppnAccount) {
      throw new Error(`PPN Masukan (${PPN_ACCOUNTS.masukan}) account is not configured`);
    }

    let allocatedSoFar = 0;
    let totalToInventory = 0;
    let totalToCOGS = 0;

    for (let i = 0; i < selected.length && total > 0; i++) {
      const line = selected[i];
      const lineValue = Number(line.lineTotal);
      const allocated =
        i === selected.length - 1
          ? round2(total - allocatedSoFar)
          : round2((total * lineValue) / totalValue);
      allocatedSoFar += allocated;

      // Re-read the product inside the loop so repeated products stay consistent.
      const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
      const purchasedQty = Number(line.quantity);
      const onHand = Number(product.quantityOnHand);
      const unsoldFraction = purchasedQty > 0 ? Math.min(1, onHand / purchasedQty) : 0;
      const toInventory = round2(allocated * unsoldFraction);
      const toCOGS = round2(allocated - toInventory);

      totalToInventory = round2(totalToInventory + toInventory);
      totalToCOGS = round2(totalToCOGS + toCOGS);

      // Raise the remaining units' weighted-average unit cost by their share.
      if (onHand > 0 && toInventory > 0) {
        const oldUnitCost = Number(product.unitCost);
        const newUnitCost = round2((onHand * oldUnitCost + toInventory) / onHand);
        await tx.product.update({
          where: { id: product.id },
          data: { unitCost: new Prisma.Decimal(newUnitCost) },
        });
      }
    }

    // Build the balanced journal entry. Dr Inventory + Dr COGS / Cr offset.
    const lines: { accountId: string; debit: number; credit: number; description?: string }[] = [];
    if (totalToInventory > 0) {
      lines.push({ accountId: inventoryAccount.id, debit: totalToInventory, credit: 0, description: "Tambahan biaya persediaan" });
    }
    if (totalToCOGS > 0) {
      lines.push({ accountId: cogsAccount.id, debit: totalToCOGS, credit: 0, description: "Tambahan HPP (unit terjual)" });
    }
    // Claimable import VAT — an asset, not a cost. Does not touch inventory/COGS.
    if (ppnImpor > 0 && ppnAccount) {
      lines.push({ accountId: ppnAccount.id, debit: ppnImpor, credit: 0, description: "PPN Masukan (PPN Impor)" });
    }
    lines.push({ accountId: offsetAccount.id, debit: 0, credit: round2(total + ppnImpor), description: input.memo ?? "Biaya impor (freight/asuransi/bea masuk) + PPN Impor" });

    const journalEntry = await createJournalEntry(
      {
        date: input.date,
        memo: input.memo || `Biaya impor / PPN Impor — ${purchase.reference ?? purchase.id}`,
        reference: input.reference,
        sourceType: JournalSourceType.LANDED_COST,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    // Store the entry against the purchase so it shows on the purchase detail.
    await tx.landedCost.create({
      data: {
        purchaseId: purchase.id,
        date: input.date,
        reference: input.reference ?? null,
        freight: new Prisma.Decimal(freight),
        insurance: new Prisma.Decimal(insurance),
        beaMasuk: new Prisma.Decimal(beaMasuk),
        ppnImpor: new Prisma.Decimal(ppnImpor),
        toInventory: new Prisma.Decimal(totalToInventory),
        toCOGS: new Prisma.Decimal(totalToCOGS),
        journalEntryId: journalEntry.id,
        createdById: input.createdById,
      },
    });

    return { journalEntryId: journalEntry.id, totalToInventory, totalToCOGS, total, freight, insurance, beaMasuk, ppnImpor };
  });
}
