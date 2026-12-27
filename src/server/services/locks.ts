import { Prisma } from "@/generated/prisma";

type Tx = Prisma.TransactionClient;

type LockableTable =
  | "Sale"
  | "Purchase"
  | "Payment"
  | "JournalEntry"
  | "SalesReturn"
  | "Loan"
  | "FixedAsset"
  | "PayrollRun"
  | "ExpenseRequest"
  | "CustomerRebate"
  | "AssemblyOrder"
  | "Customer"
  | "Supplier"
  | "Product"
  | "PurchaseOrder"
  | "RecurringExpense";

/**
 * Claim a record until the transaction ends. Call it first in anything that
 * looks at a record's status and then acts on it. Of two people who press the
 * same button at the same moment, the second then waits, reads the new status
 * and is told so, instead of posting everything twice.
 */
export async function lockRow(tx: Tx, table: LockableTable, id: string) {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id = ${id} FOR UPDATE`
  );
}

/**
 * Take turns for something that has no record yet, such as handing out the next
 * number of a series. Held until the transaction ends.
 */
export async function lockName(tx: Tx, name: string) {
  await tx.$queryRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${name}))::text`);
}

/** The next number of a series such as SJ-0001, counting past 9999. */
export async function nextNumber(
  tx: Tx,
  table: "DeliveryNote" | "AssemblyOrder" | "PurchaseOrder",
  prefix: string
): Promise<string> {
  await lockName(tx, `number:${prefix}`);
  const [row] = await tx.$queryRaw<{ last: number | null }[]>(Prisma.sql`
    SELECT MAX(SUBSTRING(number FROM ${prefix.length + 1}::int)::int) AS last
    FROM ${Prisma.raw(`"${table}"`)}
    WHERE number ~ ${`^${prefix}[0-9]+$`}`);
  return `${prefix}${String(Number(row?.last ?? 0) + 1).padStart(4, "0")}`;
}
