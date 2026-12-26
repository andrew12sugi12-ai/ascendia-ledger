import { prisma } from "@/lib/prisma";
import type { AccountInput } from "@/lib/validation/account";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { isPostingAccount, POSTING_CODES } from "@/server/services/posting-accounts";

export async function listAccounts() {
  return prisma.account.findMany({ orderBy: { code: "asc" } });
}

export async function listActiveAccounts() {
  return prisma.account.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
  });
}

type AccountRow = { id: string; code: string; name: string; type: string };

/** An account as a choice in a form. */
export const accountOption = (a: Pick<AccountRow, "id" | "code" | "name">) => ({
  id: a.id,
  label: `${a.code} — ${a.name}`,
});

export const isCashBank = (a: AccountRow) => a.type === "ASSET" && a.code.startsWith("10");

/**
 * A debt the app doesn't keep a list for, such as a bank loan. Hutang Dagang is the
 * sum of the suppliers' cards, so a debt booked there by hand would be on none of them.
 */
export const isOtherDebt = (a: AccountRow) => a.type === "LIABILITY" && !isPostingAccount(a.code);

// Cash & bank accounts use codes 1000–1099 by convention.
export async function listCashBankAccounts() {
  return prisma.account.findMany({
    where: { isActive: true, type: "ASSET", code: { startsWith: "10" } },
    orderBy: { code: "asc" },
  });
}

// Accounts a sale/purchase can be settled against: any cash/bank account,
// plus the receivable (sale on credit) or payable (purchase on credit) account.
// `alsoId` keeps the account of a document being edited, active or not.
export async function listSettlementAccounts(kind: "sale" | "purchase", alsoId?: string) {
  const controlCode = kind === "sale" ? "1100" : "2000";
  return prisma.account.findMany({
    where: {
      OR: [
        { isActive: true, type: "ASSET", code: { startsWith: "10" } },
        { isActive: true, code: controlCode },
        { id: alsoId ?? "" },
      ],
    },
    orderBy: { code: "asc" },
  });
}

// Accounts import costs can be paid from or owed on: cash and bank, or a debt the
// app doesn't keep a list for (Hutang Bea Cukai & Impor). Not Hutang Dagang: that
// one is the sum of the suppliers' cards, and this bill is on none of them.
export async function listLandedCostOffsetAccounts() {
  return prisma.account.findMany({
    where: {
      isActive: true,
      OR: [
        { type: "ASSET", code: { startsWith: "10" } },
        { type: "LIABILITY", code: { notIn: POSTING_CODES } },
      ],
    },
    orderBy: { code: "asc" },
  });
}

export async function getAccount(id: string) {
  return prisma.account.findUnique({ where: { id } });
}

const accountData = (input: AccountInput) => ({
  code: input.code.trim(),
  name: input.name.trim(),
  type: input.type,
  normalBalance: input.normalBalance,
  isActive: input.isActive,
  notes: input.notes?.trim() || null,
  expenseCategory: input.type === "EXPENSE" ? input.expenseCategory ?? "OPERATIONAL" : null,
  // Long-term only meaningful for assets & liabilities.
  isLongTerm: input.type === "ASSET" || input.type === "LIABILITY" ? !!input.isLongTerm : false,
});

export async function createAccount(input: AccountInput) {
  return prisma.account.create({ data: accountData(input) });
}

export async function updateAccount(id: string, input: AccountInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.account.findUniqueOrThrow({ where: { id } });
    const data = accountData(input);
    // Sales, purchases and payroll look these accounts up by their code.
    if (
      isPostingAccount(before.code) &&
      (data.code !== before.code ||
        data.type !== before.type ||
        data.normalBalance !== before.normalBalance ||
        !data.isActive)
    ) {
      throw new UserError(
        `The app posts to account ${before.code} by itself, so its code, type and status can't change.`,
        `Akun ${before.code} dipakai otomatis oleh sistem, jadi kode, jenis, dan statusnya tidak bisa diubah.`
      );
    }
    const account = await tx.account.update({ where: { id }, data });
    const changed = (["code", "name", "type", "normalBalance", "isActive"] as const).filter(
      (key) => before[key] !== account[key]
    );
    if (changed.length > 0) {
      await logAudit(
        "UPDATE_ACCOUNT",
        {
          accountId: id,
          code: account.code,
          name: account.name,
          before: Object.fromEntries(changed.map((key) => [key, before[key]])),
          after: Object.fromEntries(changed.map((key) => [key, account[key]])),
        },
        userId,
        tx
      );
    }
    return account;
  });
}

export async function deleteAccount(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const account = await tx.account.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { journalLines: true } } },
    });
    if (isPostingAccount(account.code)) {
      throw new UserError(
        `The app posts to account ${account.code} by itself, so it can't be deleted.`,
        `Akun ${account.code} dipakai otomatis oleh sistem, jadi tidak bisa dihapus.`
      );
    }
    if (account._count.journalLines > 0) {
      throw new UserError(
        "This account has journal entries and can't be deleted. Set it to Inactive instead.",
        "Akun ini sudah punya jurnal, jadi tidak bisa dihapus. Ubah statusnya menjadi Nonaktif."
      );
    }
    await tx.account.delete({ where: { id } });
    await logAudit(
      "DELETE_ACCOUNT",
      { accountId: id, code: account.code, name: account.name },
      userId,
      tx
    );
  });
}

export async function getAccountBalance(accountId: string, asOfDate?: Date) {
  // Sum in Postgres instead of pulling every line into Node. Keeps the same
  // return shape; stays O(1) rows over the wire as the ledger grows.
  const agg = await prisma.journalLine.aggregate({
    where: {
      accountId,
      ...(asOfDate ? { journalEntry: { date: { lte: asOfDate } } } : {}),
    },
    _sum: { debit: true, credit: true },
  });

  return {
    totalDebit: Number(agg._sum.debit ?? 0),
    totalCredit: Number(agg._sum.credit ?? 0),
  };
}
