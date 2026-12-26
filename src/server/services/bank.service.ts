import { Prisma } from "@/generated/prisma";
import { matchBank, mergeStatements } from "@/lib/bank-match";
import { csvRows, readStatement, StatementError, type Cell } from "@/lib/bank-statement";
import { prisma } from "@/lib/prisma";
import { businessDay, businessToday } from "@/lib/report-dates";
import { UserError } from "@/server/errors";
import { getAccountBalance, isCashBank } from "@/server/services/accounts.service";
import { logAudit } from "@/server/services/audit.service";
import { lockName } from "@/server/services/locks";
import type { BankPairInput } from "@/lib/validation/bank";

const DAY = 86_400_000;
// What happened just before or after a month can belong to something inside it.
const MARGIN = 31 * DAY;

const cents = (n: number) => Math.round(n * 100) / 100;
const total = (rows: { amount: number }[]) => cents(rows.reduce((s, r) => s + r.amount, 0));
/** Some older entries carry a time of day; the bank only knows days. */
const dayOf = (date: Date) => new Date(`${businessDay(date)}T00:00:00.000Z`);

// ── Reading the file ────────────────────────────────────────────────────────

async function excelSheets(bytes: Buffer): Promise<Cell[][][]> {
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as ArrayBuffer);
  return book.worksheets.map((sheet) => {
    const rows: Cell[][] = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const cells: Cell[] = [];
      row.eachCell({ includeEmpty: false }, (cell, column) => {
        const value = cell.value;
        const plain =
          value === null || typeof value === "number" || value instanceof Date
            ? value
            : cell.type === ExcelJS.ValueType.Formula && typeof cell.result === "number"
              ? cell.result
              : cell.text;
        cells[column - 1] = plain;
      });
      rows.push(Array.from(cells));
    });
    return rows;
  });
}

const WRONG_FILE = new UserError(
  "This file can't be read. Download the statement as CSV or Excel. An old Excel file (.xls) works after you open it in Excel and save it as .xlsx.",
  "File ini tidak bisa dibaca. Unduh mutasi dalam bentuk CSV atau Excel. File Excel lama (.xls) bisa dipakai setelah dibuka di Excel lalu disimpan sebagai .xlsx."
);

const PROBLEMS = {
  NO_COLUMNS: [
    "No table with a date and an amount was found in this file. Is it the account statement (mutasi) from the bank?",
    "Tabel dengan kolom tanggal dan jumlah tidak ditemukan di file ini. Apakah ini file mutasi rekening dari bank?",
  ],
  NO_LINES: [
    "There are no transactions in this file.",
    "Tidak ada transaksi di file ini.",
  ],
  NO_DIRECTION: [
    "This file doesn't show which amounts came in and which went out. Download the statement with separate debit and credit columns.",
    "File ini tidak menunjukkan mana uang masuk dan mana uang keluar. Unduh mutasi yang punya kolom debet dan kredit.",
  ],
} satisfies Record<StatementError["problem"], [string, string]>;

async function readFile(bytes: Buffer) {
  const start = bytes.subarray(0, 4).toString("latin1");
  if (start === "%PDF" || start === "\xD0\xCF\x11\xE0" || /^\s*</.test(start)) throw WRONG_FILE;
  const sheets = start.startsWith("PK")
    ? await excelSheets(bytes).catch(() => {
        throw WRONG_FILE;
      })
    : [csvRows(bytes.toString(start.startsWith("\xFF\xFE") ? "utf16le" : "utf8"))];
  let problem: StatementError = new StatementError("NO_COLUMNS");
  for (const rows of sheets) {
    try {
      return readStatement(rows, businessToday());
    } catch (err) {
      if (!(err instanceof StatementError)) throw err;
      if (err.problem !== "NO_COLUMNS") problem = err;
    }
  }
  throw new UserError(...PROBLEMS[problem.problem]);
}

// ── Statements ──────────────────────────────────────────────────────────────

/** Statements of an account, the first uploaded first. */
const loadStatements = (
  db: Prisma.TransactionClient,
  accountId: string,
  period?: { from: Date; to: Date }
) =>
  db.bankStatement.findMany({
    where: {
      accountId,
      ...(period && { periodStart: { lte: period.to }, periodEnd: { gte: period.from } }),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { lines: { orderBy: { position: "asc" } } },
  });

type StoredStatement = Awaited<ReturnType<typeof loadStatements>>[number];

const linesOf = (statement: StoredStatement) =>
  statement.lines.map((l) => ({
    ...l,
    amount: Number(l.amount),
    balance: l.balance === null ? null : Number(l.balance),
  }));

export async function importStatement(
  input: { accountId: string; fileName: string; bytes: Buffer },
  userId: string
) {
  const statement = await readFile(input.bytes);
  return prisma.$transaction(
    async (tx) => {
      const account = await tx.account.findUniqueOrThrow({ where: { id: input.accountId } });
      if (!isCashBank(account)) {
        throw new UserError("Choose a cash/bank account", "Pilih akun kas/bank");
      }
      // Two uploads of the same file at once would otherwise both look new.
      await lockName(tx, `bank:${account.id}`);
      const before = await loadStatements(tx, account.id, {
        from: statement.periodStart,
        to: statement.periodEnd,
      });
      const known = before.map(linesOf);
      const added =
        mergeStatements<{ date: Date; amount: number; description: string }>([
          ...known,
          statement.lines,
        ]).length - mergeStatements(known).length;
      const newDays = !before.some(
        (s) => s.periodStart <= statement.periodStart && s.periodEnd >= statement.periodEnd
      );
      if (added === 0 && !newDays) {
        throw new UserError(
          "Everything in this file was already uploaded.",
          "Semua transaksi di file ini sudah pernah diunggah."
        );
      }
      const { id } = await tx.bankStatement.create({
        data: {
          accountId: account.id,
          fileName: input.fileName.slice(0, 200),
          periodStart: statement.periodStart,
          periodEnd: statement.periodEnd,
          createdById: userId,
          lines: {
            createMany: {
              data: statement.lines.map((line, position) => ({
                ...line,
                description: line.description.slice(0, 500),
                position,
              })),
            },
          },
        },
      });
      await logAudit(
        "UPLOAD_BANK_STATEMENT",
        {
          statementId: id,
          account: `${account.code} ${account.name}`,
          file: input.fileName,
          from: statement.periodStart,
          to: statement.periodEnd,
          transactions: statement.lines.length,
        },
        userId,
        tx
      );
      return {
        added,
        repeated: statement.lines.length - added,
        skipped: statement.skipped,
        wrongBalances: statement.wrongBalances ?? 0,
        month: businessDay(statement.periodEnd).slice(0, 7),
      };
    },
    { timeout: 60_000 }
  );
}

export async function deleteStatement(id: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const statement = await tx.bankStatement.delete({
      where: { id },
      include: { account: { select: { code: true, name: true } } },
    });
    await tx.bankMatch.deleteMany({ where: { lines: { none: {} } } });
    await logAudit(
      "DELETE_BANK_STATEMENT",
      {
        statementId: id,
        account: `${statement.account.code} ${statement.account.name}`,
        file: statement.fileName,
        from: statement.periodStart,
        to: statement.periodEnd,
      },
      userId,
      tx
    );
  });
}

// ── Comparing with the books ────────────────────────────────────────────────

/** What entries did to one account. An entry that took out what it put in did nothing. */
async function loadEntries(
  db: Prisma.TransactionClient,
  accountId: string,
  where: Prisma.JournalEntryWhereInput
) {
  const entries = await db.journalEntry.findMany({
    where: { ...where, lines: { some: { accountId } } },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      date: true,
      memo: true,
      reference: true,
      sourceType: true,
      lines: { where: { accountId }, select: { debit: true, credit: true } },
      payment: {
        select: { customer: { select: { name: true } }, supplier: { select: { name: true } } },
      },
    },
  });
  return entries
    .map(({ lines, payment, date, ...e }) => ({
      ...e,
      date: dayOf(date),
      party: payment?.customer?.name ?? payment?.supplier?.name ?? null,
      amount: cents(lines.reduce((s, l) => s + Number(l.debit) - Number(l.credit), 0)),
    }))
    .filter((e) => e.amount !== 0);
}

/** Pairs made by hand that still add up. After an edit of the entry they may not. */
async function loadMatches(db: Prisma.TransactionClient, accountId: string, ids: string[]) {
  const matches = await db.bankMatch.findMany({
    where: { id: { in: ids } },
    include: { lines: true, entries: { select: { journalEntryId: true } } },
  });
  const entryIds = matches.flatMap((m) => m.entries.map((e) => e.journalEntryId));
  const entries = new Map(
    (await loadEntries(db, accountId, { id: { in: entryIds } })).map((e) => [e.id, e])
  );
  return matches.flatMap((m) => {
    const lines = m.lines.map((l) => ({
      id: l.id,
      date: l.date,
      description: l.description,
      amount: Number(l.amount),
    }));
    const own = m.entries.flatMap((e) => entries.get(e.journalEntryId) ?? []);
    const agrees =
      lines.length > 0 && own.length === m.entries.length && total(lines) === total(own);
    return agrees ? [{ id: m.id, lines, entries: own }] : [];
  });
}

const unique = (ids: (string | null)[]) => [...new Set(ids.filter((id): id is string => !!id))];

/** A month of one account: what the bank says next to what is in the books. */
export async function getBankMatching(accountId: string, month: string) {
  const [year, number] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const last = new Date(Date.UTC(year, number, 0));
  const from = new Date(first.getTime() - MARGIN);
  const to = new Date(last.getTime() + MARGIN);
  const inMonth = (x: { date: Date }) => x.date >= first && x.date <= last;

  const statements = await loadStatements(prisma, accountId, { from, to });
  const lines = mergeStatements(statements.map(linesOf));
  const [matches, entries] = await Promise.all([
    loadMatches(prisma, accountId, unique(lines.map((l) => l.matchId))),
    loadEntries(prisma, accountId, {
      date: { gte: from, lt: new Date(to.getTime() + DAY) },
    }),
  ]);
  const paired = new Set(matches.flatMap((m) => [...m.lines, ...m.entries]).map((x) => x.id));
  const found = matchBank(
    lines.filter((l) => !paired.has(l.id)),
    entries.filter((e) => !paired.has(e.id))
  );

  // An entry can only be missing at the bank on days we have the statement of.
  const covered = (date: Date) =>
    statements.some((s) => date >= s.periodStart && date <= s.periodEnd);
  const days: Date[] = [];
  for (let d = first; d <= last; d = new Date(d.getTime() + DAY)) if (covered(d)) days.push(d);

  const onlyBooks = found.onlyBooks.filter(inMonth);
  return {
    files: statements
      .filter((s) => s.periodStart <= last && s.periodEnd >= first)
      .map(({ id, fileName, periodStart, periodEnd, lines }) => ({
        id,
        fileName,
        periodStart,
        periodEnd,
        count: lines.length,
      })),
    days: { covered: days.length, all: last.getUTCDate() },
    balance: days.length > 0 ? await compareBalances(accountId, lines, days) : null,
    onlyBank: found.onlyBank.filter(inMonth),
    similar: found.similar.filter((p) => inMonth(p.line) || inMonth(p.entry)),
    onlyBooks: onlyBooks.filter((e) => covered(e.date)),
    /** Entries on days without a statement: nothing can be said about them. */
    unknown: onlyBooks.filter((e) => !covered(e.date)).length,
    matched: [
      ...matches,
      ...found.pairs.map((p) => ({ id: null, lines: [p.line], entries: [p.entry] })),
    ]
      .filter((m) => m.lines.some(inMonth) || m.entries.some(inMonth))
      .sort((a, b) => a.lines[0].date.getTime() - b.lines[0].date.getTime()),
    /** Everything still without a partner, also just outside this month. */
    open: {
      lines: [...found.onlyBank, ...found.similar.map((p) => p.line)],
      entries: [...found.onlyBooks, ...found.similar.map((p) => p.entry)],
    },
  };
}

export type BankMatching = Awaited<ReturnType<typeof getBankMatching>>;

type BalanceLine = { date: Date; amount: number; balance: number | null };

/**
 * The bank's balance and ours on the last day of the statement, and how far they
 * were already apart when it began. Null when the file has no balances.
 */
async function compareBalances(accountId: string, lines: BalanceLine[], days: Date[]) {
  const [first, day] = [days[0], days[days.length - 1]];
  const closing = lines.filter((l) => l.date <= day).at(-1);
  if (!closing || closing.balance === null) return null;
  const booksAt = async (end: Date) => {
    const { totalDebit, totalCredit } = await getAccountBalance(accountId, end);
    return cents(totalDebit - totalCredit);
  };
  const opening = lines.find((l) => l.date >= first);
  const [books, booksBefore] = await Promise.all([
    booksAt(new Date(day.getTime() + DAY - 1)),
    booksAt(new Date(first.getTime() - 1)),
  ]);
  const before =
    opening && opening.date <= day && opening.balance !== null
      ? cents(opening.balance - opening.amount - booksBefore)
      : cents(closing.balance - booksBefore);
  return { day, bank: closing.balance, books, difference: cents(closing.balance - books), before };
}

/** The accounts that can be matched, the ones with a statement first. */
export async function listBankAccounts() {
  const accounts = await prisma.account.findMany({
    where: { type: "ASSET", code: { startsWith: "10" }, OR: [{ isActive: true }, { bankStatements: { some: {} } }] },
    orderBy: { code: "asc" },
    include: { _count: { select: { bankStatements: true } } },
  });
  return accounts.map(({ id, code, name, _count }) => ({
    id,
    code,
    name,
    statements: _count.bankStatements,
  }));
}

// ── Pairs made by hand ──────────────────────────────────────────────────────

export async function pairBank({ lineIds, entryIds }: BankPairInput, userId: string) {
  await prisma.$transaction(async (tx) => {
    const lines = await tx.bankLine.findMany({
      where: { id: { in: lineIds } },
      include: { statement: { select: { accountId: true } } },
    });
    const accountId = lines[0]?.statement.accountId;
    if (
      !accountId ||
      lines.length !== new Set(lineIds).size ||
      lines.some((l) => l.statement.accountId !== accountId)
    ) {
      throw new UserError(
        "One of these is no longer there. Reload the page.",
        "Salah satunya sudah tidak ada. Muat ulang halaman."
      );
    }
    await lockName(tx, `bank:${accountId}`);
    const entries = await loadEntries(tx, accountId, { id: { in: entryIds } });
    if (entries.length !== new Set(entryIds).size) {
      throw new UserError(
        "One of these is no longer there. Reload the page.",
        "Salah satunya sudah tidak ada. Muat ulang halaman."
      );
    }
    const amounts = lines.map((l) => ({ amount: Number(l.amount) }));
    if (total(amounts) !== total(entries)) {
      throw new UserError(
        "The amounts are not the same. Correct the entry in the ERP first.",
        "Jumlahnya tidak sama. Perbaiki dulu catatannya di ERP."
      );
    }

    // Pairs that no longer add up are shown as open, and make way for new ones.
    const used = await tx.bankMatch.findMany({
      where: {
        OR: [
          { lines: { some: { id: { in: lineIds } } } },
          { entries: { some: { journalEntryId: { in: entryIds } } } },
        ],
      },
      select: { id: true },
    });
    const usedIds = used.map((m) => m.id);
    if ((await loadMatches(tx, accountId, usedIds)).length > 0) {
      throw new UserError(
        "One of these was already matched. Reload the page.",
        "Salah satunya sudah dicocokkan. Muat ulang halaman."
      );
    }
    await tx.bankMatch.deleteMany({ where: { id: { in: usedIds } } });
    const { id } = await tx.bankMatch.create({
      data: {
        createdById: userId,
        lines: { connect: lines.map((l) => ({ id: l.id })) },
        entries: { create: entries.map((e) => ({ journalEntryId: e.id })) },
      },
    });
    await logAudit(
      "MATCH_BANK",
      {
        matchId: id,
        bank: lines.map((l) => l.description).join(" + "),
        books: entries.map((e) => e.memo ?? e.reference ?? "").join(" + "),
        amount: total(entries),
      },
      userId,
      tx
    );
  });
}

export async function unpairBank(id: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const match = await tx.bankMatch.delete({ where: { id }, include: { lines: true } });
    await logAudit(
      "UNMATCH_BANK",
      { matchId: id, bank: match.lines.map((l) => l.description).join(" + ") },
      userId,
      tx
    );
  });
}

// ── Recording what is missing ───────────────────────────────────────────────

/** What a form can be filled in with for a line of the bank that isn't in the books. */
export async function getBankPrefill(lineId: string | undefined) {
  if (!lineId) return undefined;
  const line = await prisma.bankLine.findUnique({
    where: { id: lineId },
    include: { statement: { select: { accountId: true } } },
  });
  if (!line) return undefined;
  const amount = Number(line.amount);
  const { accountId } = line.statement;
  return {
    date: line.date,
    amount: Math.abs(amount),
    moneyIn: amount > 0,
    accountId,
    description: line.description,
    /** Back to where the line was, which has found its partner by then. */
    back: `/bank?account=${accountId}&month=${businessDay(line.date).slice(0, 7)}`,
  };
}

export type BankPrefill = NonNullable<Awaited<ReturnType<typeof getBankPrefill>>>;
