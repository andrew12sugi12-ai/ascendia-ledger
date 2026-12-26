"use server";

import { prisma } from "@/lib/prisma";
import { saleSchema, type SaleInput } from "@/lib/validation/sale";
import { mutate, requireAccounting } from "@/server/action";
import { isPosted } from "@/server/sale-status";
import { assertCreditOk } from "@/server/services/credit.service";
import { deleteSale, recordSale, saleFigures, updateSale } from "@/server/services/sales.service";

type Options = {
  /** Someone saw which credit rule this breaks and chose to go ahead. */
  override?: boolean;
};

/** What the toko owes for a sale: the goods after discount, and PPN. */
function invoiceTotal(input: SaleInput) {
  const { figures } = saleFigures(input);
  return figures.totalAmount.plus(figures.ppnAmount).toNumber();
}

export async function recordSaleAction(input: SaleInput, options?: Options) {
  return mutate(async () => {
    const user = await requireAccounting();
    const sale = saleSchema.parse(input);
    await assertCreditOk(
      sale.customerId,
      sale.paymentAccountId,
      invoiceTotal(sale),
      options?.override
    );
    const { id } = await recordSale({ ...sale, createdById: user.id });
    return { id };
  });
}

export async function updateSaleAction(id: string, input: SaleInput, options?: Options) {
  return mutate(async () => {
    const user = await requireAccounting();
    const sale = saleSchema.parse(input);
    const before = await prisma.sale.findUnique({ where: { id } });
    // Only what the toko will owe on top of what this invoice already added.
    const owed =
      before &&
      isPosted(before.status) &&
      before.customerId === sale.customerId &&
      before.paymentAccountId === sale.paymentAccountId
        ? Number(before.totalAmount) + Number(before.ppnAmount)
        : 0;
    await assertCreditOk(
      sale.customerId,
      sale.paymentAccountId,
      invoiceTotal(sale) - owed,
      options?.override
    );
    await updateSale(id, sale, user.id);
    return { id };
  });
}

export async function deleteSaleAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deleteSale(id, user.id);
  });
}
