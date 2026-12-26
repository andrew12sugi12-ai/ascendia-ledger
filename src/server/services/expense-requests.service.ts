import { prisma } from "@/lib/prisma";
import { ExpenseRequestStatus, type Prisma, type Role } from "@/generated/prisma";
import { businessDay, businessToday } from "@/lib/report-dates";
import { EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { recordExpense } from "@/server/services/expenses.service";
import { lockRow } from "@/server/services/locks";
import { isLocked } from "@/server/services/period.service";

type Tx = Prisma.TransactionClient;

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
  status: ExpenseRequestStatus;
  submittedBy: string;
  submittedByRole: Role | null;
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
    status: ExpenseRequestStatus;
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
  const roleById = new Map(users.map((u) => [u.id, u.role]));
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

const OPEN_STATUSES: ExpenseRequestStatus[] = [
  ExpenseRequestStatus.PENDING,
  ExpenseRequestStatus.NEEDS_PROOF,
];

// The approval queue. A claim that was sent back for proof stays in it: it is
// still undecided, and the proof may never come.
export async function listPendingExpenseRequests(): Promise<ExpenseRequestRow[]> {
  const rows = await prisma.expenseRequest.findMany({
    where: { status: { in: OPEN_STATUSES } },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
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

/** Claim an undecided request, so that two people can't decide on it at once. */
async function lockOpenClaim(tx: Tx, id: string) {
  await lockRow(tx, "ExpenseRequest", id);
  const req = await tx.expenseRequest.findUniqueOrThrow({ where: { id } });
  if (!OPEN_STATUSES.includes(req.status)) {
    throw new UserError(
      "This claim was already approved or rejected. Reload the page.",
      "Pengajuan ini sudah disetujui atau ditolak. Muat ulang halaman."
    );
  }
  return req;
}

// Approve (optionally a partial amount) and post the expense to the ledger.
// `approvedAmount` null = approve the full requested amount.
export async function approveExpenseRequest(
  id: string,
  approverId: string,
  paidFromAccountId: string,
  approvedAmount?: number | null
) {
  return prisma.$transaction(async (tx) => {
    const req = await lockOpenClaim(tx, id);
    const requested = Number(req.amount);
    const approved = approvedAmount == null ? requested : approvedAmount;
    if (!(approved > 0)) {
      throw new UserError(
        "Approved amount must be greater than zero",
        "Jumlah yang disetujui harus lebih dari nol"
      );
    }
    if (approved > requested) {
      throw new UserError(
        "Approved amount cannot exceed the requested amount",
        "Jumlah yang disetujui tidak boleh melebihi yang diajukan"
      );
    }

    const category = EXPENSE_CATEGORIES.find((c) => c === req.category) ?? "OTHER";
    // The cost belongs to the day it was made, unless that month is closed.
    const closed = await isLocked(req.date, tx);
    const notes = [
      approved < requested ? `reimburse sebagian dari ${requested}` : "",
      closed ? `biaya tanggal ${businessDay(req.date)}` : "",
    ].filter(Boolean);
    const entry = await recordExpense(
      {
        date: closed ? businessToday() : req.date,
        description: `${req.description}${notes.length ? ` (${notes.join(", ")})` : ""}`,
        amount: approved,
        category,
        paidFromAccountId,
        createdById: approverId,
      },
      tx
    );
    await tx.expenseRequest.update({
      where: { id },
      data: {
        status: ExpenseRequestStatus.APPROVED,
        approvedAmount: approved,
        reviewedById: approverId,
        reviewedAt: new Date(),
        rejectReason: null,
        journalEntryId: entry.id,
      },
    });
    await logAudit(
      "EXPENSE_REQUEST_APPROVE",
      { id, description: req.description, requested, approved },
      approverId,
      tx
    );
  });
}

/** An approval was undone: the claim waits for a decision again. */
export async function reopenClaimTx(tx: Tx, id: string, userId: string) {
  const req = await tx.expenseRequest.update({
    where: { id },
    data: {
      status: ExpenseRequestStatus.PENDING,
      approvedAmount: null,
      reviewedById: null,
      reviewedAt: null,
      journalEntryId: null,
    },
  });
  await logAudit("EXPENSE_REQUEST_REOPEN", { id, description: req.description }, userId, tx);
}

// Bookkeeper returns the request to the salesman asking for (more) proof.
export async function requestMoreProofExpenseRequest(id: string, userId: string, note?: string) {
  return prisma.$transaction(async (tx) => {
    const req = await lockOpenClaim(tx, id);
    await tx.expenseRequest.update({
      where: { id },
      data: {
        status: ExpenseRequestStatus.NEEDS_PROOF,
        reviewedById: userId,
        reviewedAt: new Date(),
        rejectReason: note?.trim() || null,
      },
    });
    await logAudit(
      "EXPENSE_REQUEST_MORE_PROOF",
      { id, description: req.description, note: note?.trim() || null },
      userId,
      tx
    );
  });
}

// Attach/replace the bukti transaksi. Owner-only (enforced in the action). If the
// request was returned for more proof, uploading new proof puts it back in the
// bookkeeper's queue (PENDING).
export async function setExpenseRequestProof(
  id: string,
  proof: { path: string; name: string; type: string }
) {
  return prisma.$transaction(async (tx) => {
    await lockOpenClaim(tx, id);
    await tx.expenseRequest.update({
      where: { id },
      data: {
        proofPath: proof.path,
        proofName: proof.name,
        proofType: proof.type,
        status: ExpenseRequestStatus.PENDING,
        rejectReason: null,
      },
    });
  });
}

export async function getExpenseRequestProof(id: string) {
  return prisma.expenseRequest.findUnique({
    where: { id },
    select: {
      proofPath: true,
      proofName: true,
      proofType: true,
      createdById: true,
      status: true,
    },
  });
}

export async function rejectExpenseRequest(id: string, userId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const req = await lockOpenClaim(tx, id);
    await tx.expenseRequest.update({
      where: { id },
      data: {
        status: ExpenseRequestStatus.REJECTED,
        reviewedById: userId,
        reviewedAt: new Date(),
        rejectReason: reason?.trim() || null,
      },
    });
    await logAudit(
      "EXPENSE_REQUEST_REJECT",
      { id, description: req.description, reason: reason?.trim() || null },
      userId,
      tx
    );
  });
}
