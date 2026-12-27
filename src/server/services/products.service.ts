import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { businessToday } from "@/lib/report-dates";
import { isCkd, sellableUnits, STOCK_SELECT } from "@/lib/stock";
import type { ProductInput } from "@/lib/validation/product";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { postIfWorth } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { postingAccounts } from "@/server/services/posting-accounts";
import { openStock, round2, saveStock } from "@/server/services/stock.service";

type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;

export async function listProducts() {
  return prisma.product.findMany({
    orderBy: [{ category: "asc" }, { sku: "asc" }],
    include: {
      components: { include: { component: true } },
      usedInBikes: { select: { id: true } },
    },
  });
}

// For the SALES picker: everything that can be put on an invoice — spare parts
// and finished bikes — but NOT bike components (they're never sold on their own).
// `alsoIds` keeps products that are on an invoice being edited, whatever they are now.
export async function listSellableProducts(alsoIds: string[] = []) {
  const products = await prisma.product.findMany({
    where: { OR: [{ isActive: true, usedInBikes: { none: {} } }, { id: { in: alsoIds } }] },
    orderBy: [{ category: "asc" }, { sku: "asc" }],
    select: { id: true, sku: true, name: true, unitPrice: true, ...STOCK_SELECT },
  });
  return products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    unitPrice: Number(p.unitPrice),
    available: sellableUnits(p),
  }));
}

// Read-only stock view for SALESMAN: what can still be sold, by the same rule the
// order form uses. No price, no cost.
export async function listSalesmanStock(search?: string) {
  const q = search?.trim();
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { sku: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { sku: "asc" }],
    select: { id: true, sku: true, name: true, category: true, ...STOCK_SELECT },
  });
  return products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: p.category,
    available: sellableUnits(p),
  }));
}

// For the PURCHASE picker: everything that carries its own stock — spare parts
// and bike components — but NOT bikes (bikes are assembled, never bought).
export async function listStockableProducts(alsoIds: string[] = []) {
  return prisma.product.findMany({
    where: { OR: [{ isActive: true, components: { none: {} } }, { id: { in: alsoIds } }] },
    orderBy: [{ category: "asc" }, { sku: "asc" }],
  });
}

// Candidate parts that can be added to a bike's bill of materials: any active
// product that is not itself a bike (no nesting), excluding the bike being edited.
// `alsoIds` keeps the parts it already has, whatever they are now.
/** What a bike can be made of. Boxes are bought and counted apart from the bikes. */
export async function listComponentCandidates(excludeProductId?: string, alsoIds: string[] = []) {
  return prisma.product.findMany({
    where: {
      OR: [
        {
          isActive: true,
          category: { not: "PACKAGING" },
          components: { none: {} },
          id: { not: excludeProductId },
        },
        { id: { in: alsoIds } },
      ],
    },
    orderBy: [{ category: "asc" }, { sku: "asc" }],
  });
}

export async function getProduct(id: string) {
  return prisma.product.findUnique({
    where: { id },
    include: { components: { include: { component: true } } },
  });
}

/** A bike's parts must be plain products: a part that is itself a bike has no stock. */
async function assertPlainParts(tx: Tx, componentIds: string[], bikeId?: string) {
  const bikes = await tx.product.findFirst({
    where: { id: { in: componentIds }, OR: [{ components: { some: {} } }, { id: bikeId ?? "" }] },
    select: { name: true },
  });
  if (bikes) {
    throw new UserError(
      `${bikes.name} has a parts list of its own, so it can't be a part of this bike.`,
      `${bikes.name} punya daftar komponen sendiri, jadi tidak bisa menjadi komponen sepeda ini.`
    );
  }
}

const productData = (input: ProductInput) => ({
  sku: input.sku.trim(),
  name: input.name.trim(),
  description: input.description,
  category: input.category,
  unitPrice: input.unitPrice ?? 0,
  isActive: input.isActive,
  minStock: input.minStock ?? null,
  assembled: input.assembled ?? false,
  assemblyCommission: input.assemblyCommission ?? 0,
});

const partRows = (input: ProductInput) =>
  (input.components ?? []).map((c) => ({ componentId: c.componentId, quantity: c.quantity }));

export async function createProduct(input: ProductInput, userId: string) {
  const parts = partRows(input);
  // A CKD bike has no stock of its own; its value lives in its parts.
  const ckd = isCkd({ assembled: input.assembled, components: parts });
  const openingQty = new D(ckd ? 0 : input.openingQuantity ?? 0);
  const openingCost = new D(ckd ? 0 : input.openingUnitCost ?? 0);

  return prisma.$transaction(async (tx) => {
    await assertPlainParts(
      tx,
      parts.map((p) => p.componentId)
    );
    const product = await tx.product.create({
      data: {
        ...productData(input),
        quantityOnHand: openingQty,
        unitCost: openingCost,
        components: { create: parts },
      },
    });

    // Opening stock has value: post Dr Inventory / Cr Owner's Equity so the
    // ledger's Inventory account stays in sync with product records.
    const value = round2(product.quantityOnHand.times(product.unitCost)).toNumber();
    const account = await postingAccounts(tx);
    await postIfWorth(
      {
        date: businessToday(),
        memo: `Opening stock — ${product.sku}`,
        sourceType: JournalSourceType.MANUAL,
        createdById: userId,
        lines: [
          { accountId: account("inventory"), debit: value, credit: 0 },
          { accountId: account("equity"), debit: 0, credit: value },
        ],
      },
      tx
    );
    return product;
  });
}

const recipeKey = (assembled: boolean, parts: { componentId: string; quantity: unknown }[]) =>
  assembled || parts.length === 0
    ? "own stock"
    : parts
        .map((p) => `${p.componentId}:${Number(p.quantity)}`)
        .sort()
        .join();

export async function updateProduct(id: string, input: ProductInput) {
  const parts = partRows(input);
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Product", id);
    const before = await tx.product.findUniqueOrThrow({
      where: { id },
      include: {
        components: true,
        _count: {
          select: {
            usedInBikes: true,
            saleLines: { where: { sale: { status: "PENDING" } } },
          },
        },
      },
    });
    const recipe = recipeKey(input.assembled ?? false, parts);
    if (recipe !== recipeKey(before.assembled, before.components)) {
      // Waiting orders hold a reservation made with the old recipe.
      if (before._count.saleLines > 0) {
        throw new UserError(
          "Orders for this product are waiting for approval. Approve or reject them first, then change its parts.",
          "Masih ada order produk ini yang menunggu persetujuan. Setujui atau tolak dulu, baru ubah komponennya."
        );
      }
      if (recipe !== "own stock" && before.quantityOnHand.greaterThan(0)) {
        throw new UserError(
          `There are still ${before.quantityOnHand} finished units in stock. A CKD bike is sold as its parts, so they could no longer be sold. Keep "assembled in advance", or bring the stock to 0 first.`,
          `Masih ada ${before.quantityOnHand} unit jadi di stok. Sepeda CKD dijual dari komponennya, jadi unit itu tidak akan bisa dijual lagi. Tetap pilih "dirakit dulu", atau habiskan stoknya dulu.`
        );
      }
    }
    if (parts.length > 0) {
      if (before._count.usedInBikes > 0) {
        throw new UserError(
          "This product is a part of another bike, so it can't have a parts list of its own.",
          "Produk ini adalah komponen sepeda lain, jadi tidak bisa punya daftar komponen sendiri."
        );
      }
      await assertPlainParts(
        tx,
        parts.map((p) => p.componentId),
        id
      );
    }
    await tx.productComponent.deleteMany({ where: { bikeId: id } });
    return tx.product.update({
      where: { id },
      data: { ...productData(input), components: { create: parts } },
    });
  });
}

// Permanently remove a product. Refuses when deleting would corrupt the books:
// a product with any history is kept (use Inactive), and a part still used in a
// bike must be detached first.
//
// If the product still carries stock, that value is sitting in Persediaan (1200).
// A deletable product never has purchases or sales, so its stock can only come
// from opening stock, posted Dr Persediaan / Cr Modal. Deleting it is therefore a
// REVERSAL of that opening entry (Dr Modal / Cr Persediaan), NOT a business loss:
// it must not hit the income statement.
export async function deleteProduct(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Product", id);
    const product = await tx.product.findUniqueOrThrow({
      where: { id },
      include: {
        _count: {
          select: {
            purchaseLines: true,
            purchaseOrderLines: true,
            saleLines: true,
            salesReturnLines: true,
            assembliesAsBike: true,
            assemblyConsumption: true,
            usedInBikes: true,
          },
        },
      },
    });
    const { usedInBikes, ...history } = product._count;
    if (Object.values(history).some((n) => n > 0)) {
      throw new UserError(
        "This product has orders, purchases, sales or assemblies on record, so it can't be deleted. Set it to Inactive instead.",
        "Produk ini sudah punya riwayat pesanan, pembelian, penjualan, atau perakitan, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif."
      );
    }
    if (usedInBikes > 0) {
      throw new UserError(
        "This part is still used in a bike's parts list. Take it off that list first.",
        "Komponen ini masih dipakai di daftar komponen sepeda. Lepaskan dulu dari daftar itu."
      );
    }

    const value = round2(product.quantityOnHand.times(product.unitCost)).toNumber();
    const account = await postingAccounts(tx);
    await postIfWorth(
      {
        date: businessToday(),
        memo: `Hapus produk ${product.sku}: reversal sisa stok awal (${product.quantityOnHand})`,
        sourceType: JournalSourceType.MANUAL,
        createdById: userId,
        lines: [
          { accountId: account("equity"), debit: value, credit: 0 },
          { accountId: account("inventory"), debit: 0, credit: value },
        ],
      },
      tx
    );
    await tx.product.delete({ where: { id } });
    await logAudit(
      "DELETE_PRODUCT",
      { productId: id, sku: product.sku, name: product.name, quantity: product.quantityOnHand, value },
      userId,
      tx
    );
  });
}

/** Bring the recorded stock in line with a count. The difference is a cost or gain. */
export async function adjustStock(input: {
  productId: string;
  actualQuantity: number;
  reason: string;
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const stock = await openStock(tx, [input.productId]);
    const { sku, name, quantityOnHand: before } = stock.row(input.productId);
    const counted = new D(input.actualQuantity);
    if (counted.equals(before)) {
      throw new UserError(
        `The stock is already ${before}, so there is nothing to adjust.`,
        `Stoknya sudah ${before}, jadi tidak ada yang perlu disesuaikan.`
      );
    }
    const change = stock.setCount(input.productId, counted).toNumber();
    await saveStock(tx, stock);

    // Loss (counted < recorded): Dr Penyesuaian / Cr Persediaan. Gain: the reverse.
    const account = await postingAccounts(tx);
    const amount = Math.abs(change);
    const [debit, credit] =
      change < 0
        ? [account("stockAdjustment"), account("inventory")]
        : [account("inventory"), account("stockAdjustment")];
    await postIfWorth(
      {
        date: businessToday(),
        memo: `Opname ${sku}: ${input.reason} (${before} -> ${counted})`,
        sourceType: JournalSourceType.ADJUSTMENT,
        createdById: input.createdById,
        lines: [
          { accountId: debit, debit: amount, credit: 0 },
          { accountId: credit, debit: 0, credit: amount },
        ],
      },
      tx
    );
    await logAudit(
      "ADJUST_STOCK",
      { productId: input.productId, sku, name, before, after: counted, reason: input.reason },
      input.createdById,
      tx
    );
  });
}
