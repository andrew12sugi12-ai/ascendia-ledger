import { prisma } from "@/lib/prisma";
import { Prisma, JournalSourceType } from "@/generated/prisma";
import { amountIn, betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { businessToday } from "@/lib/report-dates";
import { UnbalancedEntryError, UserError } from "@/server/errors";
import { lockRow } from "@/server/services/locks";
import { logAudit } from "@/server/services/audit.service";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";

type DbClient = typeof prisma | Prisma.TransactionClient;
type Tx = Prisma.TransactionClient;

export type JournalLineData = {
  accountId: string;
  debit: number;
  credit: number;
  description?: string | null;
};

export type CreateJournalEntryInput = {
  date: Date;
  memo?: string | null;
  reference?: string | null;
  sourceType?: JournalSourceType;
  createdById: string;
  lines: JournalLineData[];
  /**
   * Free goods are a real purchase or return that is worth nothing. Those
   * documents must point to an entry, so let it exist without lines.
   */
  mayBeEmpty?: boolean;
};

const cents = (n: number) => Math.round(n * 100) / 100;

const isTyped = (source: JournalSourceType | undefined) =>
  source === undefined || source === JournalSourceType.MANUAL || source === JournalSourceType.EXPENSE;

/** The double-entry rules, and amounts to the cent as the database stores them. */
function checkedLines(input: Pick<CreateJournalEntryInput, "lines" | "sourceType" | "mayBeEmpty">) {
  let lines = input.lines.map((l) => ({ ...l, debit: cents(l.debit), credit: cents(l.credit) }));
  // A document posts all the lines it has, also ones worth nothing (a free item,
  // no cost of goods). Those say nothing in the books. A person who types an
  // empty line made a mistake.
  if (!isTyped(input.sourceType)) lines = lines.filter((l) => l.debit !== 0 || l.credit !== 0);
  if (input.mayBeEmpty && lines.length === 0) return lines;

  if (lines.length < 2) {
    throw new UserError(
      "A journal entry requires at least two lines",
      "Jurnal membutuhkan minimal dua baris"
    );
  }
  for (const line of lines) {
    if (line.debit > 0 === line.credit > 0) {
      throw new UserError(
        "Each journal line must have exactly one of debit or credit greater than zero",
        "Setiap baris jurnal harus berisi salah satu: debit atau kredit"
      );
    }
  }
  const totalDebit = cents(lines.reduce((sum, l) => sum + l.debit, 0));
  const totalCredit = cents(lines.reduce((sum, l) => sum + l.credit, 0));
  if (totalDebit !== totalCredit) throw new UnbalancedEntryError(totalDebit, totalCredit);
  return lines;
}

const lineRows = (lines: JournalLineData[]) =>
  lines.map((line) => ({
    accountId: line.accountId,
    debit: new Prisma.Decimal(line.debit),
    credit: new Prisma.Decimal(line.credit),
    description: line.description,
  }));

export async function createJournalEntry(input: CreateJournalEntryInput, db: DbClient = prisma) {
  await assertPeriodOpen(input.date, input.createdById, db);
  const lines = checkedLines(input);
  return db.journalEntry.create({
    data: {
      date: input.date,
      memo: input.memo,
      reference: input.reference,
      sourceType: input.sourceType ?? JournalSourceType.MANUAL,
      createdById: input.createdById,
      lines: { create: lineRows(lines) },
    },
    include: { lines: { include: { account: true } } },
  });
}

/** Post a document's entry, or nothing when it has no value. Returns its id. */
export async function postIfWorth(input: CreateJournalEntryInput, tx: Tx): Promise<string | null> {
  const worth = input.lines.some((l) => cents(l.debit) !== 0 || cents(l.credit) !== 0);
  return worth ? (await createJournalEntry(input, tx)).id : null;
}

/**
 * Bring a document's entry in line with the edited document. The entry keeps its
 * id, author and time. The caller has already checked both dates for the lock.
 */
export async function rewriteJournalEntry(
  id: string,
  input: Omit<CreateJournalEntryInput, "createdById">,
  tx: Tx
) {
  const lines = checkedLines(input);
  await tx.journalLine.deleteMany({ where: { journalEntryId: id } });
  await tx.journalEntry.update({
    where: { id },
    data: {
      date: input.date,
      memo: input.memo,
      reference: input.reference,
      lines: { create: lineRows(lines) },
    },
  });
}

/**
 * Rewrite a document's optional entry: change it, post it for the first time, or
 * remove it when the document is no longer worth anything.
 */
export async function syncJournalEntry(
  id: string | null,
  input: CreateJournalEntryInput,
  tx: Tx
): Promise<string | null> {
  const worth = input.lines.some((l) => cents(l.debit) !== 0 || cents(l.credit) !== 0);
  if (!id) return worth ? (await createJournalEntry(input, tx)).id : null;
  if (worth) {
    await rewriteJournalEntry(id, input, tx);
    return id;
  }
  await tx.journalEntry.delete({ where: { id } });
  return null;
}

/**
 * Undoing a document takes its full value out of Persediaan with its entry. When
 * units it brought in were sold on in the meantime, part of that value already
 * went to HPP with them, and less than that left the stock list. Correct HPP by
 * the difference, dated today: the months those units were sold in stay closed.
 */
export async function postStockDifference(
  input: { booked: Prisma.Decimal; leftStock: Prisma.Decimal; memo: string; userId: string },
  tx: Tx
) {
  const difference = cents(input.booked.minus(input.leftStock).toNumber());
  if (difference === 0) return;
  const account = await postingAccounts(tx);
  const amount = Math.abs(difference);
  const [debit, credit] =
    difference > 0
      ? [account("inventory"), account("cogs")]
      : [account("cogs"), account("inventory")];
  await createJournalEntry(
    {
      date: businessToday(),
      memo: input.memo,
      sourceType: JournalSourceType.ADJUSTMENT,
      createdById: input.userId,
      lines: [
        { accountId: debit, debit: amount, credit: 0 },
        { accountId: credit, debit: 0, credit: amount },
      ],
    },
    tx
  );
}

// ── Where an entry comes from ───────────────────────────────────────────────

const ORIGIN_INCLUDE = {
  lines: { include: { account: true } },
  createdBy: true,
  purchase: { select: { id: true } },
  saleRevenue: { select: { id: true } },
  saleCOGS: { select: { id: true } },
  payment: { select: { id: true } },
  returnRevenue: { select: { id: true } },
  returnCOGS: { select: { id: true } },
  landedCost: { select: { purchaseId: true } },
  loanDisbursement: { select: { id: true } },
  loanInstallment: { select: { id: true, loanId: true, sequence: true } },
  loanEvent: { select: { loanId: true } },
  payrollRun: { select: { id: true, periodYear: true, periodMonth: true } },
  assetAcquisition: { select: { id: true } },
  depreciation: { select: { id: true, fixedAssetId: true, sequence: true } },
  assetEvent: { select: { fixedAssetId: true } },
  assemblyOrder: { select: { id: true } },
} satisfies Prisma.JournalEntryInclude;

export type JournalEntryWithOrigin = Prisma.JournalEntryGetPayload<{
  include: typeof ORIGIN_INCLUDE;
}>;

/**
 * What an entry belongs to. Only `free` entries may be changed by hand: any other
 * one mirrors a document, and changing one without the other makes the books
 * disagree with the stock list, the customer's debt or the schedule.
 */
export type JournalOrigin =
  | { kind: "free" }
  | { kind: "opening" }
  | { kind: "adjustment" }
  | { kind: "claim"; id: string }
  | { kind: "rebate"; id: string }
  | {
      kind:
        | "purchase"
        | "sale"
        | "payment"
        | "return"
        | "landedCost"
        | "loan"
        | "loanPayment"
        | "payroll"
        | "asset"
        | "depreciation"
        | "assembly";
      /** The document this entry mirrors. */
      id: string;
      /** The page that shows it. */
      pageId: string;
    };

// Opening balances and the reversals posted when a product, customer or supplier
// is deleted are written as manual entries. They back a figure kept elsewhere.
const AUTOMATIC_MEMO =
  /^(Opening balance — |Opening stock — |Hapus produk |Hapus pelanggan |Hapus pemasok |Koreksi saldo awal )/;
const CONTROL_ACCOUNTS = ["1100", "1200", "2000"];
const EQUITY_ACCOUNT = "3000";

export function isOpeningEntry(entry: {
  sourceType: JournalSourceType;
  memo: string | null;
  lines: { account: { code: string } }[];
}) {
  const codes = entry.lines.map((l) => l.account.code);
  return (
    entry.sourceType === JournalSourceType.MANUAL &&
    AUTOMATIC_MEMO.test(entry.memo ?? "") &&
    codes.includes(EQUITY_ACCOUNT) &&
    codes.some((c) => CONTROL_ACCOUNTS.includes(c))
  );
}

export async function getJournalOrigin(
  entry: JournalEntryWithOrigin,
  db: DbClient = prisma
): Promise<JournalOrigin> {
  if (entry.purchase) {
    return { kind: "purchase", id: entry.purchase.id, pageId: entry.purchase.id };
  }
  const sale = entry.saleRevenue ?? entry.saleCOGS;
  if (sale) return { kind: "sale", id: sale.id, pageId: sale.id };
  if (entry.payment) return { kind: "payment", id: entry.payment.id, pageId: entry.payment.id };
  const ret = entry.returnRevenue ?? entry.returnCOGS;
  if (ret) return { kind: "return", id: ret.id, pageId: ret.id };
  if (entry.landedCost) {
    return { kind: "landedCost", id: entry.id, pageId: entry.landedCost.purchaseId };
  }
  if (entry.loanInstallment) {
    return {
      kind: "loanPayment",
      id: entry.loanInstallment.id,
      pageId: entry.loanInstallment.loanId,
    };
  }
  const loanId = entry.loanDisbursement?.id ?? entry.loanEvent?.loanId;
  if (loanId) return { kind: "loan", id: loanId, pageId: loanId };
  if (entry.payrollRun) {
    return { kind: "payroll", id: entry.payrollRun.id, pageId: entry.payrollRun.id };
  }
  if (entry.depreciation) {
    return {
      kind: "depreciation",
      id: entry.depreciation.id,
      pageId: entry.depreciation.fixedAssetId,
    };
  }
  const assetId = entry.assetAcquisition?.id ?? entry.assetEvent?.fixedAssetId;
  if (assetId) return { kind: "asset", id: assetId, pageId: assetId };
  if (entry.assemblyOrder) {
    return { kind: "assembly", id: entry.assemblyOrder.id, pageId: entry.assemblyOrder.id };
  }

  // Linked by a plain id, without a database relation.
  if (entry.sourceType === JournalSourceType.PAYMENT) {
    const payment = await db.payment.findFirst({
      where: { clearJournalEntryId: entry.id },
      select: { id: true },
    });
    if (payment) return { kind: "payment", id: payment.id, pageId: payment.id };
  }
  if (entry.sourceType === JournalSourceType.EXPENSE) {
    const claim = await db.expenseRequest.findUnique({
      where: { journalEntryId: entry.id },
      select: { id: true },
    });
    if (claim) return { kind: "claim", id: claim.id };
  }
  if (entry.sourceType === JournalSourceType.REBATE) {
    const rebate = await db.customerRebate.findFirst({
      where: { journalEntryId: entry.id },
      select: { id: true },
    });
    if (rebate) return { kind: "rebate", id: rebate.id };
  }
  if (entry.sourceType === JournalSourceType.ADJUSTMENT) return { kind: "adjustment" };
  if (isOpeningEntry(entry)) return { kind: "opening" };
  return { kind: "free" };
}

/** Why an entry can't be changed on its own, and where to go instead. */
export function notFreeError(kind: Exclude<JournalOrigin["kind"], "free">) {
  const where: Record<typeof kind, [en: string, id: string]> = {
    opening: [
      "This entry is an opening balance or opening stock. Change it on the customer or supplier page, or correct the stock with an adjustment.",
      "Jurnal ini adalah saldo awal atau stok awal. Ubah di halaman pelanggan atau pemasok, atau koreksi stoknya lewat penyesuaian stok.",
    ],
    adjustment: [
      "This is a stock adjustment. To correct it, record a new adjustment with the right count.",
      "Ini penyesuaian stok. Untuk mengoreksinya, catat penyesuaian baru dengan jumlah yang benar.",
    ],
    claim: [
      "This expense comes from an approved claim, so it can't be edited here.",
      "Biaya ini berasal dari pengajuan yang sudah disetujui, jadi tidak bisa diubah di sini.",
    ],
    rebate: [
      "This entry belongs to a rebate, so it can't be edited here.",
      "Jurnal ini milik sebuah rabat, jadi tidak bisa diubah di sini.",
    ],
    purchase: [
      "This entry belongs to a purchase. Change or delete the purchase instead.",
      "Jurnal ini milik sebuah pembelian. Ubah atau hapus pembeliannya.",
    ],
    sale: [
      "This entry belongs to a sale. Change or delete the sale instead.",
      "Jurnal ini milik sebuah penjualan. Ubah atau hapus penjualannya.",
    ],
    payment: [
      "This entry belongs to a payment. Delete the payment instead.",
      "Jurnal ini milik sebuah pembayaran. Hapus pembayarannya.",
    ],
    return: [
      "This entry belongs to a sales return. Delete the return instead.",
      "Jurnal ini milik sebuah retur penjualan. Hapus returnya.",
    ],
    landedCost: [
      "This entry belongs to an import cost. Remove that cost on the purchase page instead.",
      "Jurnal ini milik biaya impor. Hapus biaya itu di halaman pembeliannya.",
    ],
    loan: [
      "This entry belongs to a loan and can't be changed here.",
      "Jurnal ini milik sebuah pinjaman dan tidak bisa diubah di sini.",
    ],
    loanPayment: [
      "This entry is a loan installment, so it can't be edited here.",
      "Jurnal ini adalah angsuran pinjaman, jadi tidak bisa diubah di sini.",
    ],
    payroll: [
      "This entry is a payroll, so it can't be edited here.",
      "Jurnal ini adalah penggajian, jadi tidak bisa diubah di sini.",
    ],
    asset: [
      "This entry belongs to a fixed asset and can't be changed here.",
      "Jurnal ini milik sebuah aset tetap dan tidak bisa diubah di sini.",
    ],
    depreciation: [
      "This entry is a month of depreciation, so it can't be edited here.",
      "Jurnal ini adalah penyusutan bulanan, jadi tidak bisa diubah di sini.",
    ],
    assembly: [
      "This entry belongs to an assembly order. Undo the assembly instead.",
      "Jurnal ini milik sebuah perakitan. Batalkan perakitannya.",
    ],
  };
  return new UserError(...where[kind]);
}

export async function getEntryForChangeTx(tx: Tx, id: string) {
  await lockRow(tx, "JournalEntry", id);
  return tx.journalEntry.findUniqueOrThrow({ where: { id }, include: ORIGIN_INCLUDE });
}

const auditLines = (lines: JournalEntryWithOrigin["lines"]) =>
  lines.map((l) => ({
    account: `${l.account.code} ${l.account.name}`,
    debit: l.debit,
    credit: l.credit,
  }));

// Editing by hand: only entries a person typed (manual entries and expenses).
export async function updateJournalEntry(
  id: string,
  input: Omit<CreateJournalEntryInput, "sourceType" | "createdById">,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const existing = await getEntryForChangeTx(tx, id);
    const origin = await getJournalOrigin(existing, tx);
    if (origin.kind !== "free" || !isTyped(existing.sourceType)) {
      throw notFreeError(origin.kind === "free" ? "adjustment" : origin.kind);
    }
    await assertPeriodOpen([existing.date, input.date], userId, tx);
    await rewriteJournalEntry(id, { ...input, sourceType: existing.sourceType }, tx);
    await logAudit(
      existing.sourceType === JournalSourceType.EXPENSE ? "UPDATE_EXPENSE" : "UPDATE_JOURNAL_ENTRY",
      {
        entryId: id,
        memo: input.memo,
        date: input.date,
        before: { date: existing.date, memo: existing.memo, lines: auditLines(existing.lines) },
      },
      userId,
      tx
    );
    return { id };
  });
}

export async function deleteFreeEntryTx(tx: Tx, entry: JournalEntryWithOrigin, userId: string) {
  await assertPeriodOpen(entry.date, userId, tx);
  await tx.journalEntry.delete({ where: { id: entry.id } });
  await logAudit(
    entry.sourceType === JournalSourceType.EXPENSE ? "DELETE_EXPENSE" : "DELETE_JOURNAL_ENTRY",
    {
      entryId: entry.id,
      date: entry.date,
      memo: entry.memo,
      sourceType: entry.sourceType,
      lines: auditLines(entry.lines),
    },
    userId,
    tx
  );
}

export async function listLatestEntries(take: number) {
  return prisma.journalEntry.findMany({
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take,
    include: { lines: true, createdBy: { select: { name: true } } },
  });
}

/** One page of the journal. `status` is the kind of entry (a JournalSourceType). */
export async function listJournalEntries(filter: ListFilter) {
  const { q, status, page } = filter;
  const amount = amountIn(q);
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.JournalEntryWhereInput = {
    date: betweenDays(filter),
    sourceType: status in JournalSourceType ? (status as JournalSourceType) : undefined,
    OR: q
      ? [
          { memo: text },
          { reference: text },
          { lines: { some: { account: { OR: [{ name: text }, { code: { startsWith: q } }] } } } },
          ...(amount ? [{ lines: { some: { OR: [{ debit: amount }, { credit: amount }] } } }] : []),
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.journalEntry.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { lines: true, createdBy: { select: { name: true } } },
    }),
    prisma.journalEntry.count({ where }),
  ]);
  return { rows, total };
}

export async function getJournalEntry(id: string) {
  return prisma.journalEntry.findUnique({ where: { id }, include: ORIGIN_INCLUDE });
}
