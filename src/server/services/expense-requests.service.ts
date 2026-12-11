import { prisma } from "@/lib/prisma";
import { recordExpense } from "@/server/services/expenses.service";
import { EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import { logAudit } from "@/server/services/audit.service";

export type ExpenseRequestInput = {
  date: Date;
  description: string;
  amount: number;
  category: (typeof EXPENSE_CATEGORIES)[number];
  createdById: string;
};

export async function createExpenseRequest(input: ExpenseRequestInput) {
  return prisma.expenseRequest.create({
    data: {
      date: input.date,
      description: input.description,
      amount: input.amount,
      category: input.category,
      createdById: input.createdById,
    },
  });
}

export type ExpenseRequestRow = {
  id: string;
  date: Date;
  description: string;
  amount: number;
  category: string;
  status: string;
  submittedBy: string;
  submittedByRole: string | null;
  rejectReason: string | null;
  hasProof: boolean;
  approvedAmount: number | null;
  createdAt: Date;
};

async function withSubmitterNames(
  rows: {
    id: string;
    date: Date;
    description: string;
    amount: unknown;
    approvedAmount: unknown;
    category: string;
    status: string;
    createdById: string;
    rejectReason: string | null;
    proofPath: string | null;
    createdAt: Date;
  }[]
): Promise<ExpenseRequestRow[]> {
  const ids = [...new Set(rows.map((r) => r.createdById))];
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, name: true, role: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.name]));
  const roleById = new Map(users.map((u) => [u.id, u.role as string]));
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    description: r.description,
    amount: Number(r.amount),
    category: r.category,
    status: r.status,
    submittedBy: nameById.get(r.createdById) ?? "—",
    submittedByRole: roleById.get(r.createdById) ?? null,
    rejectReason: r.rejectReason,
    hasProof: Boolean(r.proofPath),
    approvedAmount: r.approvedAmount == null ? null : Number(r.approvedAmount),
    createdAt: r.createdAt,
  }));
}

export async function listPendingExpenseRequests(): Promise<ExpenseRequestRow[]> {
  const rows = await prisma.expenseRequest.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
  });
  return withSubmitterNames(rows);
}

export async function listMyExpenseRequests(
  userId: string,
  range?: { start: Date; end: Date }
): Promise<ExpenseRequestRow[]> {
  const rows = await prisma.expenseRequest.findMany({
    where: {
      createdById: userId,
      ...(range ? { date: { gte: range.start, lte: range.end } } : {}),
    },
    orderBy: { date: "desc" },
    take: range ? undefined : 50,
  });
  return withSubmitterNames(rows);
}

const OPEN_STATUSES = ["PENDING", "NEEDS_PROOF"];

// Approve (optionally a partial amount) and post the expense to the ledger.
// `approvedAmount` null = approve the full requested amount.
export async function approveExpenseRequest(
  id: string,
  approverId: string,
  paidFromAccountId: string,
  approvedAmount?: number | null
) {
  const req = await prisma.expenseRequest.findUnique({ where: { id } });
  if (!req) throw new Error("Expense request not found");
  if (!OPEN_STATUSES.includes(req.status)) throw new Error("This request has already been reviewed");

  const requested = Number(req.amount);
  const approved = approvedAmount == null ? requested : approvedAmount;
  if (!(approved > 0)) throw new Error("Approved amount must be greater than zero");
  if (approved > requested) throw new Error("Approved amount cannot exceed the requested amount");

  const category = EXPENSE_CATEGORIES.includes(req.category as (typeof EXPENSE_CATEGORIES)[number])
    ? (req.category as (typeof EXPENSE_CATEGORIES)[number])
    : "OTHER";

  const partial = approved < requested;
  // Post the expense to the ledger (debit expense account, credit cash/bank).
  const entry = await recordExpense({
    date: req.date,
    description: partial
      ? `${req.description} (reimburse sebagian dari ${requested})`
      : req.description,
    amount: approved,
    category,
    paidFromAccountId,
    createdById: approverId,
  });

  const updated = await prisma.expenseRequest.update({
    where: { id },
    data: {
      status: "APPROVED",
      approvedAmount: approved,
      reviewedById: approverId,
      reviewedAt: new Date(),
      journalEntryId: entry.id,
    },
  });

  await logAudit(
    "EXPENSE_REQUEST_APPROVE",
    { id, description: req.description, requested, approved },
    approverId
  );

  return updated;
}

// Bookkeeper returns the request to the salesman asking for (more) proof.
export async function requestMoreProofExpenseRequest(id: string, userId: string, note?: string) {
  const req = await prisma.expenseRequest.findUnique({ where: { id } });
  if (!req) throw new Error("Expense request not found");
  if (!OPEN_STATUSES.includes(req.status)) throw new Error("This request has already been reviewed");

  const updated = await prisma.expenseRequest.update({
    where: { id },
    data: {
      status: "NEEDS_PROOF",
      reviewedById: userId,
      reviewedAt: new Date(),
      rejectReason: note ?? null,
    },
  });

  await logAudit("EXPENSE_REQUEST_MORE_PROOF", { id, note: note ?? null }, userId);
  return updated;
}

// Attach/replace the bukti transaksi. Owner-only (enforced in the action). If the
// request was returned for more proof, uploading new proof puts it back in the
// bookkeeper's queue (PENDING).
export async function setExpenseRequestProof(
  id: string,
  proof: { path: string; name: string; type: string }
) {
  const req = await prisma.expenseRequest.findUnique({ where: { id } });
  if (!req) throw new Error("Expense request not found");
  if (!OPEN_STATUSES.includes(req.status)) {
    throw new Error("This request has already been reviewed");
  }
  return prisma.expenseRequest.update({
    where: { id },
    data: {
      proofPath: proof.path,
      proofName: proof.name,
      proofType: proof.type,
      status: "PENDING",
      rejectReason: null,
    },
  });
}

export async function getExpenseRequestProof(id: string) {
  return prisma.expenseRequest.findUnique({
    where: { id },
    select: { proofPath: true, proofName: true, proofType: true, createdById: true },
  });
}

export async function rejectExpenseRequest(id: string, userId: string, reason?: string) {
  const req = await prisma.expenseRequest.findUnique({ where: { id } });
  if (!req) throw new Error("Expense request not found");
  if (req.status !== "PENDING") throw new Error("This request has already been reviewed");

  const updated = await prisma.expenseRequest.update({
    where: { id },
    data: {
      status: "REJECTED",
      reviewedById: userId,
      reviewedAt: new Date(),
      rejectReason: reason ?? null,
    },
  });

  await logAudit(
    "EXPENSE_REQUEST_REJECT",
    { id, description: req.description, reason: reason ?? null },
    userId
  );

  return updated;
}
