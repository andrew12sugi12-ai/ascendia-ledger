import { prisma } from "@/lib/prisma";
import {
  GiroStatus,
  JournalSourceType,
  PaymentMethod,
  PaymentType,
  Prisma,
} from "@/generated/prisma";
import { amountIn, betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { businessToday } from "@/lib/report-dates";
import type { GiroBounceInput, GiroClearInput, PaymentInput } from "@/lib/validation/payment";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry, type JournalLineData } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";
import { checkOrderFor } from "@/server/services/purchase-orders.service";

type Tx = Prisma.TransactionClient;

function isGiro(method: PaymentMethod) {
  return method === PaymentMethod.GIRO || method === PaymentMethod.CEK;
}

export async function recordPayment(input: PaymentInput & { createdById: string }) {
  return prisma.$transaction(async (tx) => {
    const isReceipt = input.type === "CUSTOMER_RECEIPT";
    const purchaseOrderId = isReceipt ? null : input.purchaseOrderId || null;
    if (purchaseOrderId) {
      await checkOrderFor(tx, purchaseOrderId, { supplierId: input.supplierId! });
    }
    const account = await postingAccounts(tx);
    const controlId = account(isReceipt ? "receivable" : "payable");

    const method = input.method ?? PaymentMethod.TRANSFER;
    // A giro/cek received from a customer is not cash yet: it parks in the
    // Giro-in-Transit account until it clears. The customer's AR still drops.
    const giroReceipt = isReceipt && isGiro(method);

    const settleAmount = input.amount;
    // Early-payment discount — only on a plain (non-giro) customer receipt.
    const discount =
      isReceipt && !giroReceipt && (input.discount ?? 0) > 0
        ? Math.min(input.discount as number, settleAmount)
        : 0;

    const cashAmount = input.cashAmount ?? input.amount;
    const fxDiff = Math.round((settleAmount - cashAmount) * 100) / 100;
    // FX only applies to real cash movement, and never alongside a discount.
    const hasFx = fxDiff !== 0 && !giroReceipt && discount === 0;

    const party = isReceipt
      ? await tx.customer.findUniqueOrThrow({ where: { id: input.customerId! } })
      : await tx.supplier.findUniqueOrThrow({ where: { id: input.supplierId! } });

    // For a giro receipt the money lands in Giro-in-Transit, not the bank yet.
    const debitAccountId = giroReceipt ? account("giroInTransit") : input.accountId;
    // Cash actually hitting the bank on a receipt: settle amount less any discount.
    const received = giroReceipt ? settleAmount : discount > 0 ? settleAmount - discount : cashAmount;

    const lines: JournalLineData[] = isReceipt
      ? [
          { accountId: debitAccountId, debit: received, credit: 0 },
          { accountId: controlId, debit: 0, credit: settleAmount },
        ]
      : [
          { accountId: controlId, debit: settleAmount, credit: 0 },
          { accountId: input.accountId, debit: 0, credit: cashAmount },
        ];
    if (discount > 0) {
      lines.push({
        accountId: account("salesDeductions"),
        debit: discount,
        credit: 0,
        description: "Potongan pelunasan",
      });
    }
    if (hasFx) {
      const debit = lines.reduce((s, l) => s + l.debit, 0);
      const credit = lines.reduce((s, l) => s + l.credit, 0);
      lines.push({
        accountId: account("exchangeDifference"),
        debit: Math.max(credit - debit, 0),
        credit: Math.max(debit - credit, 0),
        description: "Selisih kurs",
      });
    }

    const methodLabel = method.toLowerCase();
    const journalEntry = await createJournalEntry(
      {
        date: input.date,
        memo:
          input.memo ||
          `Pembayaran (${methodLabel}) ${isReceipt ? "dari" : "ke"} ${party.name}`,
        reference: input.reference || input.instrumentNumber,
        sourceType: JournalSourceType.PAYMENT,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    return tx.payment.create({
      data: {
        date: input.date,
        type: isReceipt ? PaymentType.CUSTOMER_RECEIPT : PaymentType.SUPPLIER_PAYMENT,
        method,
        customerId: isReceipt ? input.customerId : null,
        supplierId: isReceipt ? null : input.supplierId,
        purchaseOrderId,
        accountId: input.accountId,
        amount: settleAmount,
        cashAmount: hasFx ? cashAmount : null,
        discount: discount > 0 ? discount : null,
        instrumentNumber: input.instrumentNumber,
        instrumentBank: input.instrumentBank,
        dueDate: input.dueDate ?? null,
        giroStatus: giroReceipt ? GiroStatus.PENDING : null,
        reference: input.reference,
        memo: input.memo,
        journalEntryId: journalEntry.id,
        createdById: input.createdById,
      },
      include: { customer: true, supplier: true, account: true },
    });
  });
}

/** Claim a giro/cek that is still waiting for the bank, to record what the bank did on `date`. */
async function lockPendingGiro(tx: Tx, paymentId: string, date: Date) {
  await lockRow(tx, "Payment", paymentId);
  const payment = await tx.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { customer: { select: { name: true } } },
  });
  if (payment.giroStatus !== GiroStatus.PENDING) {
    throw new UserError(
      "This giro/cek was already cleared or bounced. Reload the page.",
      "Giro/cek ini sudah cair atau sudah ditolak. Muat ulang halaman."
    );
  }
  if (date > businessToday()) {
    throw new UserError("This date is still to come.", "Tanggal ini belum tiba.");
  }
  if (date < payment.date) {
    const received = payment.date.toLocaleDateString("id-ID");
    throw new UserError(
      `This giro/cek was only received on ${received}.`,
      `Giro/cek ini baru diterima tanggal ${received}.`
    );
  }
  return payment;
}

// Clear a pending giro/cek receipt: Dr Bank (the payment's account) / Cr Giro in Transit.
export async function clearGiroPayment(
  paymentId: string,
  { date }: GiroClearInput,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const payment = await lockPendingGiro(tx, paymentId, date);
    const account = await postingAccounts(tx);
    const amount = Number(payment.amount);
    const entry = await createJournalEntry(
      {
        date,
        memo: `Giro cair — ${payment.instrumentNumber ?? payment.id}`,
        reference: payment.instrumentNumber,
        sourceType: JournalSourceType.PAYMENT,
        createdById: userId,
        lines: [
          { accountId: payment.accountId, debit: amount, credit: 0 },
          { accountId: account("giroInTransit"), debit: 0, credit: amount },
        ],
      },
      tx
    );
    await tx.payment.update({
      where: { id: paymentId },
      data: { giroStatus: GiroStatus.CLEARED, clearJournalEntryId: entry.id },
    });
    await logAudit(
      "CLEAR_GIRO",
      { paymentId, number: payment.instrumentNumber, customer: payment.customer?.name, amount },
      userId,
      tx
    );
  });
}

// Bounce a pending giro/cek receipt: reverse the receipt, Dr AR / Cr Giro in
// Transit, so the customer's receivable reopens.
export async function bounceGiroPayment(
  paymentId: string,
  { date, reason }: GiroBounceInput,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const payment = await lockPendingGiro(tx, paymentId, date);
    const account = await postingAccounts(tx);
    const amount = Number(payment.amount);
    const entry = await createJournalEntry(
      {
        date,
        memo: `Giro tolak — ${payment.instrumentNumber ?? payment.id} (${reason})`,
        reference: payment.instrumentNumber,
        sourceType: JournalSourceType.PAYMENT,
        createdById: userId,
        lines: [
          { accountId: account("receivable"), debit: amount, credit: 0 },
          { accountId: account("giroInTransit"), debit: 0, credit: amount },
        ],
      },
      tx
    );
    await tx.payment.update({
      where: { id: paymentId },
      data: {
        giroStatus: GiroStatus.BOUNCED,
        bounceReason: reason,
        clearJournalEntryId: entry.id,
      },
    });
    await logAudit(
      "BOUNCE_GIRO",
      {
        paymentId,
        number: payment.instrumentNumber,
        customer: payment.customer?.name,
        amount,
        reason,
      },
      userId,
      tx
    );
  });
}

export async function deletePayment(paymentId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Payment", paymentId);
    const payment = await tx.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { customer: true, supplier: true, journalEntry: { select: { date: true } } },
    });
    // A giro/cek that cleared or bounced has a second entry, often a month later.
    const entryIds = [payment.journalEntryId, payment.clearJournalEntryId].filter(
      (id): id is string => !!id
    );
    const entries = await tx.journalEntry.findMany({
      where: { id: { in: entryIds } },
      select: { date: true },
    });
    await assertPeriodOpen([payment.date, ...entries.map((e) => e.date)], userId, tx);

    await tx.payment.delete({ where: { id: paymentId } });
    await tx.journalEntry.deleteMany({ where: { id: { in: entryIds } } });
    await logAudit(
      "DELETE_PAYMENT",
      {
        paymentId,
        date: payment.date,
        type: payment.type,
        party: payment.customer?.name ?? payment.supplier?.name,
        amount: payment.amount,
      },
      userId,
      tx
    );
  });
}

const PAYMENT_FILTERS: Record<string, Prisma.PaymentWhereInput> = {
  received: { type: PaymentType.CUSTOMER_RECEIPT },
  paid: { type: PaymentType.SUPPLIER_PAYMENT },
  giro: { giroStatus: GiroStatus.PENDING },
};

/** One page of the payment list. */
export async function listPayments(filter: ListFilter) {
  const { q, status, page } = filter;
  const amount = amountIn(q);
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.PaymentWhereInput = {
    ...PAYMENT_FILTERS[status],
    date: betweenDays(filter),
    OR: q
      ? [
          { customer: { name: text } },
          { supplier: { name: text } },
          { reference: text },
          { instrumentNumber: text },
          { memo: text },
          // The link from a journal entry to the payment it belongs to.
          { id: q },
          ...(amount ? [{ amount }, { cashAmount: amount }] : []),
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { customer: true, supplier: true, account: true },
    }),
    prisma.payment.count({ where }),
  ]);
  return { rows, total };
}

// A single payment with the parties, for the printable kwitansi (receipt).
export async function getPaymentForReceipt(id: string) {
  return prisma.payment.findUnique({
    where: { id },
    include: { customer: true, supplier: true, account: true },
  });
}

// Pending giros due to clear within `days`, for an alert panel.
export async function getPendingGiros() {
  return prisma.payment.findMany({
    where: { giroStatus: GiroStatus.PENDING },
    orderBy: { dueDate: "asc" },
    include: { customer: true, account: true },
  });
}
