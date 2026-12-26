import { SaleStatus, type Prisma } from "@/generated/prisma";
import { INVOICE_PREFIX } from "@/lib/company";
import { UserError } from "@/server/errors";
import { POSTED } from "@/server/sale-status";
import { lockName } from "@/server/services/locks";

type Tx = Prisma.TransactionClient;

const OWN = new RegExp(`^${INVOICE_PREFIX}/(\\d{4})/(\\d{1,9})$`, "i");

/** AAP/2027/0001. The count starts again each year. */
const format = (year: number, n: number) =>
  `${INVOICE_PREFIX}/${year}/${String(n).padStart(4, "0")}`;

/** The highest number given out so far for a year, 0 when there is none yet. */
async function lastOf(tx: Tx, year: number) {
  const numbers = await tx.$queryRaw<{ last: number | null }[]>`
    SELECT MAX(SUBSTRING(reference FROM '[0-9]+$')::int) AS last FROM "Sale"
    WHERE reference ~ ${`^${INVOICE_PREFIX}/${year}/[0-9]{1,9}$`}
      AND status::text = ANY(${POSTED as SaleStatus[]})`;
  return Number(numbers[0]?.last ?? 0);
}

/**
 * The number for an invoice that is being posted or changed. Without a typed one
 * it gets the next of its year. Numbers are handed out one sale at a time and
 * inside the sale's own transaction, so two people never get the same one and a
 * sale that fails to save doesn't use one up.
 *
 * Call it after the stock is locked, like everything that posts a sale does.
 */
export async function invoiceNumber(
  tx: Tx,
  invoice: {
    date: Date;
    typed?: string | null;
    /** The sale being changed, and the number it has now. */
    saleId?: string;
    current?: string | null;
  }
): Promise<string> {
  const { saleId, current } = invoice;
  const typed = invoice.typed?.trim() ?? "";
  if (current && (typed === current || (!typed && OWN.test(current)))) return current;

  await lockName(tx, "invoice-number");
  const year = invoice.date.getUTCFullYear();
  if (!typed) return format(year, (await lastOf(tx, year)) + 1);

  const own = OWN.exec(typed);
  const number = own ? format(Number(own[1]), Number(own[2])) : typed;
  const taken = await tx.sale.findFirst({
    where: {
      reference: { equals: number, mode: "insensitive" },
      status: { in: POSTED },
      id: saleId ? { not: saleId } : undefined,
    },
    select: { customer: { select: { name: true } } },
  });
  if (taken) {
    throw new UserError(
      `Invoice number ${number} is already used, for ${taken.customer.name}. Leave the number empty to get the next one.`,
      `Nomor faktur ${number} sudah dipakai untuk ${taken.customer.name}. Kosongkan nomornya supaya diisi otomatis.`
    );
  }
  if (own) {
    if (Number(own[1]) !== year) {
      throw new UserError(
        `This invoice is dated ${year}, so its number should start with ${INVOICE_PREFIX}/${year}/.`,
        `Faktur ini bertanggal tahun ${year}, jadi nomornya harus diawali ${INVOICE_PREFIX}/${year}/.`
      );
    }
    // The first number of a year may be anything: the count goes on from there.
    // After that a jump would leave a gap that is hard to explain later.
    const last = await lastOf(tx, year);
    if (last > 0 && Number(own[2]) > last + 1) {
      throw new UserError(
        `The next number is ${format(year, last + 1)}. Leave the number empty to get it.`,
        `Nomor berikutnya adalah ${format(year, last + 1)}. Kosongkan nomornya supaya diisi otomatis.`
      );
    }
  }
  return number;
}
