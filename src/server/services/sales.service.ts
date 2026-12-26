import { prisma } from "@/lib/prisma";
import { Prisma, JournalSourceType } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { InsufficientStockError } from "@/server/errors";
import { ppnOn, PPN_ACCOUNTS, resolveSaleDiscount } from "@/lib/company";

const INVENTORY_ACCOUNT_CODE = "1200";
const SALES_REVENUE_ACCOUNT_CODE = "4000";
const COGS_ACCOUNT_CODE = "5000";
const SALES_DISCOUNT_ACCOUNT_CODE = "4900"; // Retur & Potongan Penjualan

export type RecordSaleInput = {
  date: Date;
  dueDate?: Date | null;
  customerId: string;
  salesmanId?: string | null;
  paymentAccountId: string;
  reference?: string | null;
  createdById: string;
  // PPN: when true, add an 11%-effective output VAT and (optionally) its NSFP.
  isPpn?: boolean;
  fakturNumber?: string | null;
  // Whole-nota discount (potongan): a % of the subtotal OR a fixed Rupiah amount.
  discountRatePct?: number | null;
  discountAmount?: number | null;
  lines: { productId: string; quantity: number; unitPrice: number }[];
};

type Tx = Prisma.TransactionClient;

// Restore stock when a sale is reversed. For an assembled bike this returns each
// component to stock (by its per-bike quantity); for a normal product it returns
// the product's own stock. Uses the bike's CURRENT bill of materials.
export async function restoreStockForLineTx(
  tx: Tx,
  productId: string,
  quantity: Prisma.Decimal
) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: { assembled: true },
  });
  const bom = await tx.productComponent.findMany({ where: { bikeId: productId } });
  // A CKD bike (BOM, not assembled) returns its components to stock. An
  // assembled (make-to-stock) bike or a normal product returns its own stock.
  if (bom.length > 0 && !product?.assembled) {
    for (const part of bom) {
      await tx.product.update({
        where: { id: part.componentId },
        data: {
          quantityOnHand: { increment: quantity.times(new Prisma.Decimal(part.quantity)) },
        },
      });
    }
  } else {
    await tx.product.update({
      where: { id: productId },
      data: { quantityOnHand: { increment: quantity } },
    });
  }
}

// Restores stock for a sale's lines and removes the sale + its two journal
// entries — the reversible half of an edit, usable inside a shared transaction.
export async function reverseSaleTx(tx: Tx, saleId: string) {
  const sale = await tx.sale.findUniqueOrThrow({
    where: { id: saleId },
    include: { lines: true },
  });
  for (const line of sale.lines) {
    await restoreStockForLineTx(tx, line.productId, new Prisma.Decimal(line.quantity));
  }
  await tx.sale.delete({ where: { id: saleId } });
  if (sale.revenueJournalEntryId)
    await tx.journalEntry.delete({ where: { id: sale.revenueJournalEntryId } });
  if (sale.cogsJournalEntryId)
    await tx.journalEntry.delete({ where: { id: sale.cogsJournalEntryId } });
}

export async function recordSaleTx(tx: Tx, input: RecordSaleInput) {
  const [inventoryAccount, revenueAccount, cogsAccount] = await Promise.all([
    tx.account.findUnique({ where: { code: INVENTORY_ACCOUNT_CODE } }),
    tx.account.findUnique({ where: { code: SALES_REVENUE_ACCOUNT_CODE } }),
    tx.account.findUnique({ where: { code: COGS_ACCOUNT_CODE } }),
  ]);
  if (!inventoryAccount || !revenueAccount || !cogsAccount) {
    throw new Error("Required accounts (1200, 4000, 5000) are not configured");
  }

  const saleLines: {
    productId: string;
    quantity: Prisma.Decimal;
    unitPrice: Prisma.Decimal;
    unitCost: Prisma.Decimal;
    lineTotal: Prisma.Decimal;
    lineCOGS: Prisma.Decimal;
  }[] = [];

  for (const line of input.lines) {
    const requestedQty = new Prisma.Decimal(line.quantity);
    const unitPrice = new Prisma.Decimal(line.unitPrice);

    // Is this a legacy CKD bike (has a BOM and is NOT make-to-stock assembled)?
    // Assembled bikes carry their own stock and are sold like a normal product.
    const prodFlags = await tx.product.findUnique({
      where: { id: line.productId },
      select: { assembled: true },
    });
    const bom = await tx.productComponent.findMany({ where: { bikeId: line.productId } });

    let unitCost: Prisma.Decimal;

    if (bom.length > 0 && !prodFlags?.assembled) {
      // CKD bike: consume each component from stock; the bike's per-unit cost is
      // the sum of (component average cost × quantity used per bike).
      unitCost = new Prisma.Decimal(0);
      for (const part of bom) {
        const [comp] = await tx.$queryRaw<
          { id: string; name: string; quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
        >(Prisma.sql`SELECT * FROM "Product" WHERE id = ${part.componentId} FOR UPDATE`);
        if (!comp) throw new Error(`Component ${part.componentId} not found`);

        const perBike = new Prisma.Decimal(part.quantity);
        const needed = requestedQty.times(perBike);
        const available = new Prisma.Decimal(comp.quantityOnHand);

        if (needed.greaterThan(available)) {
          throw new InsufficientStockError(
            comp.name,
            available.toNumber(),
            needed.toNumber()
          );
        }

        await tx.product.update({
          where: { id: comp.id },
          data: { quantityOnHand: available.minus(needed) },
        });

        unitCost = unitCost.plus(perBike.times(new Prisma.Decimal(comp.unitCost)));
      }
    } else {
      // Normal product (spare part): consume its own stock at its average cost.
      const [product] = await tx.$queryRaw<
        { id: string; name: string; quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
      >(Prisma.sql`SELECT * FROM "Product" WHERE id = ${line.productId} FOR UPDATE`);

      if (!product) {
        throw new Error(`Product ${line.productId} not found`);
      }

      const availableQty = new Prisma.Decimal(product.quantityOnHand);
      if (requestedQty.greaterThan(availableQty)) {
        throw new InsufficientStockError(
          product.name,
          availableQty.toNumber(),
          requestedQty.toNumber()
        );
      }

      await tx.product.update({
        where: { id: line.productId },
        data: { quantityOnHand: availableQty.minus(requestedQty) },
      });

      unitCost = new Prisma.Decimal(product.unitCost);
    }

    saleLines.push({
      productId: line.productId,
      quantity: requestedQty,
      unitPrice,
      unitCost,
      lineTotal: requestedQty.times(unitPrice),
      lineCOGS: requestedQty.times(unitCost),
    });
  }

  const subtotal = saleLines.reduce((sum, l) => sum.plus(l.lineTotal), new Prisma.Decimal(0));
  const totalCOGS = saleLines.reduce((sum, l) => sum.plus(l.lineCOGS), new Prisma.Decimal(0));

  // Whole-nota discount (potongan): resolve the % or fixed amount against the
  // gross subtotal. Net goods value (= revenue, = stored totalAmount) is after it.
  const resolvedDiscount = resolveSaleDiscount(subtotal.toNumber(), {
    discountRatePct: input.discountRatePct,
    discountAmount: input.discountAmount,
  });
  const discountAmount = new Prisma.Decimal(resolvedDiscount.amount);
  const totalAmount = subtotal.minus(discountAmount);

  // PPN (output VAT) is charged on the NET (after potongan). Held in its own
  // account so revenue stays net of tax; the customer (AR) / cash owes goods + PPN.
  const isPpn = !!input.isPpn;
  const ppnAmount = new Prisma.Decimal(isPpn ? ppnOn(totalAmount.toNumber()) : 0);
  const grossAmount = totalAmount.plus(ppnAmount);

  let ppnAccountId: string | null = null;
  if (isPpn && ppnAmount.greaterThan(0)) {
    const ppnAccount = await tx.account.findUnique({
      where: { code: PPN_ACCOUNTS.keluaran },
    });
    if (!ppnAccount) {
      throw new Error(`PPN Keluaran (${PPN_ACCOUNTS.keluaran}) account is not configured`);
    }
    ppnAccountId = ppnAccount.id;
  }

  let discountAccountId: string | null = null;
  if (discountAmount.greaterThan(0)) {
    const discountAccount = await tx.account.findUnique({
      where: { code: SALES_DISCOUNT_ACCOUNT_CODE },
    });
    if (!discountAccount) {
      throw new Error(`Potongan Penjualan (${SALES_DISCOUNT_ACCOUNT_CODE}) account is not configured`);
    }
    discountAccountId = discountAccount.id;
  }

  const revenueEntry = await createJournalEntry(
    {
      date: input.date,
      reference: input.reference,
      memo: isPpn ? "Sale to customer (incl. PPN)" : "Sale to customer",
      sourceType: JournalSourceType.SALE_REVENUE,
      createdById: input.createdById,
      lines: [
        // What the customer owes / pays: net goods + PPN.
        { accountId: input.paymentAccountId, debit: grossAmount.toNumber(), credit: 0 },
        // Revenue is credited at the GROSS goods value...
        { accountId: revenueAccount.id, debit: 0, credit: subtotal.toNumber() },
        // ...and the potongan is a contra-revenue debit, so net revenue = total.
        ...(discountAccountId
          ? [{ accountId: discountAccountId, debit: discountAmount.toNumber(), credit: 0, description: "Potongan penjualan (nota)" }]
          : []),
        // Output VAT, owed to DJP.
        ...(ppnAccountId
          ? [{ accountId: ppnAccountId, debit: 0, credit: ppnAmount.toNumber() }]
          : []),
      ],
    },
    tx
  );

  const cogsEntry = await createJournalEntry(
    {
      date: input.date,
      reference: input.reference,
      memo: "Cost of goods sold",
      sourceType: JournalSourceType.SALE_COGS,
      createdById: input.createdById,
      lines: [
        { accountId: cogsAccount.id, debit: totalCOGS.toNumber(), credit: 0 },
        { accountId: inventoryAccount.id, debit: 0, credit: totalCOGS.toNumber() },
      ],
    },
    tx
  );

  return tx.sale.create({
    data: {
      date: input.date,
      dueDate: input.dueDate ?? null,
      customerId: input.customerId,
      salesmanId: input.salesmanId ? input.salesmanId : null,
      paymentAccountId: input.paymentAccountId,
      reference: input.reference,
      totalAmount,
      discountAmount,
      discountRatePct: resolvedDiscount.ratePct,
      totalCOGS,
      isPpn,
      ppnAmount,
      fakturNumber: input.fakturNumber?.trim() ? input.fakturNumber.trim() : null,
      revenueJournalEntryId: revenueEntry.id,
      cogsJournalEntryId: cogsEntry.id,
      createdById: input.createdById,
      lines: { create: saleLines },
    },
    include: { lines: { include: { product: true } }, customer: true },
  });
}

export async function recordSale(input: RecordSaleInput) {
  return prisma.$transaction((tx) => recordSaleTx(tx, input));
}

// Edit = reverse old + apply new, atomically.
export async function updateSale(saleId: string, input: RecordSaleInput) {
  return prisma.$transaction(async (tx) => {
    await reverseSaleTx(tx, saleId);
    return recordSaleTx(tx, input);
  });
}

export async function listSales() {
  return prisma.sale.findMany({
    orderBy: { date: "desc" },
    include: { customer: true, lines: true },
  });
}

export async function getSale(id: string) {
  return prisma.sale.findUnique({
    where: { id },
    include: {
      customer: true,
      salesman: true,
      paymentAccount: true,
      revenueJournalEntry: { include: { lines: { include: { account: true } } } },
      cogsJournalEntry: { include: { lines: { include: { account: true } } } },
      lines: { include: { product: true } },
    },
  });
}
