import { prisma } from "@/lib/prisma";
import { Prisma, JournalSourceType, SaleStatus } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { InsufficientStockError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { ppnOn, PPN_ACCOUNTS, resolveSaleDiscount } from "@/lib/company";

const INVENTORY_ACCOUNT_CODE = "1200";
const SALES_REVENUE_ACCOUNT_CODE = "4000";
const COGS_ACCOUNT_CODE = "5000";
const AR_ACCOUNT_CODE = "1100"; // Piutang Dagang — salesman orders are on credit
const SALES_DISCOUNT_ACCOUNT_CODE = "4900"; // Retur & Potongan Penjualan

type Tx = Prisma.TransactionClient;

export type DraftOrderInput = {
  customerId: string;
  salesmanId?: string | null;
  reference?: string | null;
  createdById: string;
  // Toko wants a Faktur Pajak: carry 11% output VAT (posted at approval).
  isPpn?: boolean;
  // Whole-nota discount (potongan): % of subtotal OR a fixed Rupiah amount.
  discountRatePct?: number | null;
  discountAmount?: number | null;
  lines: { productId: string; quantity: number; unitPrice: number }[];
};

// The underlying stock items a product draws on: a bike's components (scaled by
// its BOM), or the product itself. Shared by reserve / release / availability.
async function stockDrawTx(tx: Tx, productId: string, qty: Prisma.Decimal) {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: { assembled: true },
  });
  const bom = await tx.productComponent.findMany({ where: { bikeId: productId } });
  // A CKD bike draws on its components; an assembled (make-to-stock) bike or a
  // normal product draws on its own stock.
  if (bom.length > 0 && !product?.assembled) {
    return bom.map((p) => ({
      productId: p.componentId,
      needed: qty.times(new Prisma.Decimal(p.quantity)),
    }));
  }
  return [{ productId, needed: qty }];
}

async function assertAvailableTx(tx: Tx, productId: string, qty: Prisma.Decimal) {
  for (const draw of await stockDrawTx(tx, productId, qty)) {
    const p = await tx.product.findUniqueOrThrow({
      where: { id: draw.productId },
      select: { name: true, quantityOnHand: true, reservedQty: true },
    });
    const available = new Prisma.Decimal(p.quantityOnHand).minus(p.reservedQty);
    if (draw.needed.greaterThan(available)) {
      throw new InsufficientStockError(p.name, available.toNumber(), draw.needed.toNumber());
    }
  }
}

async function reserveTx(tx: Tx, productId: string, qty: Prisma.Decimal) {
  for (const draw of await stockDrawTx(tx, productId, qty)) {
    await tx.product.update({
      where: { id: draw.productId },
      data: { reservedQty: { increment: draw.needed } },
    });
  }
}

async function releaseTx(tx: Tx, productId: string, qty: Prisma.Decimal) {
  for (const draw of await stockDrawTx(tx, productId, qty)) {
    await tx.product.update({
      where: { id: draw.productId },
      data: { reservedQty: { decrement: draw.needed } },
    });
  }
}

// Salesman creates a draft order: no journals, no stock-out — but the stock is
// RESERVED so another order can't claim it. Posting happens at approval.
export async function createDraftOrder(input: DraftOrderInput) {
  if (input.lines.length === 0) throw new Error("Add at least one item.");

  return prisma.$transaction(async (tx) => {
    const ar = await tx.account.findUnique({ where: { code: AR_ACCOUNT_CODE } });
    if (!ar) throw new Error("Piutang Dagang (1100) account is not configured");

    const saleLines = input.lines.map((l) => {
      const quantity = new Prisma.Decimal(l.quantity);
      const unitPrice = new Prisma.Decimal(l.unitPrice);
      return {
        productId: l.productId,
        quantity,
        unitPrice,
        unitCost: new Prisma.Decimal(0), // set at approval
        lineTotal: quantity.times(unitPrice),
        lineCOGS: new Prisma.Decimal(0),
      };
    });

    // Check availability and reserve, line by line (so repeated SKUs compound).
    for (const l of saleLines) {
      await assertAvailableTx(tx, l.productId, l.quantity);
      await reserveTx(tx, l.productId, l.quantity);
    }

    const subtotal = saleLines.reduce((s, l) => s.plus(l.lineTotal), new Prisma.Decimal(0));
    const resolvedDiscount = resolveSaleDiscount(subtotal.toNumber(), {
      discountRatePct: input.discountRatePct,
      discountAmount: input.discountAmount,
    });
    const discountAmount = new Prisma.Decimal(resolvedDiscount.amount);
    const totalAmount = subtotal.minus(discountAmount); // net goods, after potongan
    const isPpn = !!input.isPpn;
    const ppnAmount = new Prisma.Decimal(isPpn ? ppnOn(totalAmount.toNumber()) : 0);

    const sale = await tx.sale.create({
      data: {
        date: new Date(),
        customerId: input.customerId,
        salesmanId: input.salesmanId || null,
        reference: input.reference || null,
        paymentAccountId: ar.id,
        totalAmount,
        discountAmount,
        discountRatePct: resolvedDiscount.ratePct,
        totalCOGS: new Prisma.Decimal(0),
        isPpn,
        ppnAmount,
        status: SaleStatus.PENDING,
        createdById: input.createdById,
        lines: { create: saleLines },
      },
      include: { customer: true },
    });

    await logAudit("CREATE_ORDER", { saleId: sale.id, customer: sale.customer.name }, input.createdById);
    return sale;
  });
}

// Accountant approves a pending order: this is the accounting event. Release the
// reservation, consume real stock at average cost, post revenue + COGS, and flip
// the order to APPROVED (it then appears on the warehouse delivery queue).
export async function approveOrder(saleId: string, approverId: string) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: { lines: true },
    });
    if (sale.status !== SaleStatus.PENDING) {
      throw new Error("Only a pending order can be approved.");
    }

    const [inventoryAccount, revenueAccount, cogsAccount] = await Promise.all([
      tx.account.findUnique({ where: { code: INVENTORY_ACCOUNT_CODE } }),
      tx.account.findUnique({ where: { code: SALES_REVENUE_ACCOUNT_CODE } }),
      tx.account.findUnique({ where: { code: COGS_ACCOUNT_CODE } }),
    ]);
    if (!inventoryAccount || !revenueAccount || !cogsAccount) {
      throw new Error("Required accounts (1200, 4000, 5000) are not configured");
    }

    let totalCOGS = new Prisma.Decimal(0);

    for (const line of sale.lines) {
      const qty = new Prisma.Decimal(line.quantity);
      // Release this line's reservation, then consume real stock.
      await releaseTx(tx, line.productId, qty);

      const bom = await tx.productComponent.findMany({ where: { bikeId: line.productId } });
      let unitCost: Prisma.Decimal;

      if (bom.length > 0) {
        unitCost = new Prisma.Decimal(0);
        for (const part of bom) {
          const [comp] = await tx.$queryRaw<
            { id: string; name: string; quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
          >(Prisma.sql`SELECT * FROM "Product" WHERE id = ${part.componentId} FOR UPDATE`);
          if (!comp) throw new Error(`Component ${part.componentId} not found`);
          const needed = qty.times(new Prisma.Decimal(part.quantity));
          const available = new Prisma.Decimal(comp.quantityOnHand);
          if (needed.greaterThan(available)) {
            throw new InsufficientStockError(comp.name, available.toNumber(), needed.toNumber());
          }
          await tx.product.update({
            where: { id: comp.id },
            data: { quantityOnHand: available.minus(needed) },
          });
          unitCost = unitCost.plus(new Prisma.Decimal(part.quantity).times(comp.unitCost));
        }
      } else {
        const [product] = await tx.$queryRaw<
          { id: string; name: string; quantityOnHand: Prisma.Decimal; unitCost: Prisma.Decimal }[]
        >(Prisma.sql`SELECT * FROM "Product" WHERE id = ${line.productId} FOR UPDATE`);
        if (!product) throw new Error(`Product ${line.productId} not found`);
        const available = new Prisma.Decimal(product.quantityOnHand);
        if (qty.greaterThan(available)) {
          throw new InsufficientStockError(product.name, available.toNumber(), qty.toNumber());
        }
        await tx.product.update({
          where: { id: line.productId },
          data: { quantityOnHand: available.minus(qty) },
        });
        unitCost = new Prisma.Decimal(product.unitCost);
      }

      const lineCOGS = qty.times(unitCost);
      totalCOGS = totalCOGS.plus(lineCOGS);
      await tx.saleLine.update({
        where: { id: line.id },
        data: { unitCost, lineCOGS },
      });
    }

    // Output VAT, if this order carries a Faktur Pajak. AR owes goods + PPN;
    // revenue stays net; PPN sits in its own liability account.
    const ppnAmount = new Prisma.Decimal(sale.ppnAmount);
    const grossAmount = sale.totalAmount.plus(ppnAmount);
    // Potongan: revenue is credited gross (net + discount); the discount is a
    // contra-revenue debit, so net revenue = totalAmount.
    const discountAmount = new Prisma.Decimal(sale.discountAmount);
    const grossRevenue = sale.totalAmount.plus(discountAmount);
    let ppnAccountId: string | null = null;
    if (sale.isPpn && ppnAmount.greaterThan(0)) {
      const ppnAccount = await tx.account.findUnique({ where: { code: PPN_ACCOUNTS.keluaran } });
      if (!ppnAccount) {
        throw new Error(`PPN Keluaran (${PPN_ACCOUNTS.keluaran}) account is not configured`);
      }
      ppnAccountId = ppnAccount.id;
    }
    let discountAccountId: string | null = null;
    if (discountAmount.greaterThan(0)) {
      const discountAccount = await tx.account.findUnique({ where: { code: SALES_DISCOUNT_ACCOUNT_CODE } });
      if (!discountAccount) {
        throw new Error(`Potongan Penjualan (${SALES_DISCOUNT_ACCOUNT_CODE}) account is not configured`);
      }
      discountAccountId = discountAccount.id;
    }

    const revenueEntry = await createJournalEntry(
      {
        date: new Date(),
        reference: sale.reference,
        memo: sale.isPpn ? "Sale to customer (approved order, incl. PPN)" : "Sale to customer (approved order)",
        sourceType: JournalSourceType.SALE_REVENUE,
        createdById: approverId,
        lines: [
          { accountId: sale.paymentAccountId, debit: grossAmount.toNumber(), credit: 0 },
          { accountId: revenueAccount.id, debit: 0, credit: grossRevenue.toNumber() },
          ...(discountAccountId
            ? [{ accountId: discountAccountId, debit: discountAmount.toNumber(), credit: 0, description: "Potongan penjualan (nota)" }]
            : []),
          ...(ppnAccountId
            ? [{ accountId: ppnAccountId, debit: 0, credit: ppnAmount.toNumber() }]
            : []),
        ],
      },
      tx
    );

    const cogsEntry = await createJournalEntry(
      {
        date: new Date(),
        reference: sale.reference,
        memo: "Cost of goods sold (approved order)",
        sourceType: JournalSourceType.SALE_COGS,
        createdById: approverId,
        lines: [
          { accountId: cogsAccount.id, debit: totalCOGS.toNumber(), credit: 0 },
          { accountId: inventoryAccount.id, debit: 0, credit: totalCOGS.toNumber() },
        ],
      },
      tx
    );

    const updated = await tx.sale.update({
      where: { id: saleId },
      data: {
        status: SaleStatus.APPROVED,
        totalCOGS,
        revenueJournalEntryId: revenueEntry.id,
        cogsJournalEntryId: cogsEntry.id,
        approvedById: approverId,
        approvedAt: new Date(),
      },
    });

    await logAudit("APPROVE_ORDER", { saleId, totalAmount: sale.totalAmount, totalCOGS }, approverId);
    return updated;
  });
}

// Accountant rejects a pending order: release the reservation, mark REJECTED. No
// journals existed, so there is nothing to reverse.
export async function rejectOrder(saleId: string, userId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: { lines: true },
    });
    if (sale.status !== SaleStatus.PENDING) {
      throw new Error("Only a pending order can be rejected.");
    }
    for (const line of sale.lines) {
      await releaseTx(tx, line.productId, new Prisma.Decimal(line.quantity));
    }
    const updated = await tx.sale.update({
      where: { id: saleId },
      data: { status: SaleStatus.REJECTED, reference: reason?.trim() ? reason.trim() : sale.reference },
    });
    await logAudit("REJECT_ORDER", { saleId, reason: reason ?? null }, userId);
    return updated;
  });
}

// Accountant approval queue.
export async function listPendingOrders() {
  return prisma.sale.findMany({
    where: { status: SaleStatus.PENDING },
    orderBy: { createdAt: "asc" },
    include: {
      customer: { select: { name: true } },
      salesman: { select: { name: true } },
      lines: { orderBy: { id: "asc" }, include: { product: { select: { sku: true, name: true } } } },
    },
  });
}

// A salesman's own orders.
export async function listMyOrders(userId: string) {
  return prisma.sale.findMany({
    where: { createdById: userId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      customer: { select: { name: true } },
      lines: { orderBy: { id: "asc" }, include: { product: { select: { sku: true, name: true } } } },
    },
  });
}
