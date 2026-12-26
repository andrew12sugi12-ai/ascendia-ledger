import { prisma } from "@/lib/prisma";
import {
  JournalSourceType,
  type AssetEventType,
  type DepreciationMethod,
  type Prisma,
} from "@/generated/prisma";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";
import { addMonths, round2 } from "@/lib/loan-schedule";
import { businessToday } from "@/lib/report-dates";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry, type JournalLineData } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";

type Tx = Prisma.TransactionClient;

export type CreateFixedAssetInput = {
  name: string;
  category?: string | null;
  reference?: string | null;
  acquisitionDate: Date;
  acquisitionCost: number;
  salvageValue: number;
  usefulLifeMonths: number;
  method: DepreciationMethod;
  assetAccountId: string;
  accumulatedAccountId: string;
  expenseAccountId: string;
  // Optional acquisition posting (Dr asset / Cr funding). Skip if already booked.
  postAcquisition: boolean;
  fundingAccountId?: string | null;
  notes?: string | null;
  createdById: string;
};

/**
 * Register a fixed asset, generate its depreciation schedule, and (optionally)
 * post the acquisition entry (Dr asset cost / Cr cash or payable).
 */
export async function createFixedAsset(input: CreateFixedAssetInput): Promise<{ assetId: string }> {
  const cost = round2(input.acquisitionCost);
  const salvage = round2(input.salvageValue);
  const schedule = buildDepreciationSchedule({
    acquisitionCost: cost,
    salvageValue: salvage,
    usefulLifeMonths: input.usefulLifeMonths,
    method: input.method,
    startDate: input.acquisitionDate,
  });

  return prisma.$transaction(async (tx) => {
    const entry =
      input.postAcquisition && input.fundingAccountId
        ? await createJournalEntry(
            {
              date: input.acquisitionDate,
              sourceType: JournalSourceType.ASSET_ACQUISITION,
              reference: input.reference,
              memo: `Asset acquisition — ${input.name}`,
              createdById: input.createdById,
              lines: [
                { accountId: input.assetAccountId, debit: cost, credit: 0 },
                { accountId: input.fundingAccountId, debit: 0, credit: cost },
              ],
            },
            tx
          )
        : null;
    const asset = await tx.fixedAsset.create({
      data: {
        name: input.name.trim(),
        category: input.category?.trim() || null,
        reference: input.reference?.trim() || null,
        acquisitionDate: input.acquisitionDate,
        acquisitionCost: cost,
        salvageValue: salvage,
        usefulLifeMonths: input.usefulLifeMonths,
        method: input.method,
        assetAccountId: input.assetAccountId,
        accumulatedAccountId: input.accumulatedAccountId,
        expenseAccountId: input.expenseAccountId,
        notes: input.notes?.trim() || null,
        createdById: input.createdById,
        acquisitionJournalEntryId: entry?.id,
        entries: { create: schedule },
      },
    });
    return { assetId: asset.id };
  });
}

/**
 * What an asset cost and what it is worth in the books. Accumulated depreciation is
 * the months posted plus any write-downs, which are booked there too but have no
 * month of their own.
 */
export function assetFigures(asset: {
  acquisitionCost: Prisma.Decimal;
  entries: { status: string; amount: Prisma.Decimal }[];
  events: { type: string; resultAmount: Prisma.Decimal | null }[];
}) {
  const cost = Number(asset.acquisitionCost);
  const posted = asset.entries
    .filter((e) => e.status === "POSTED")
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const writtenDown = asset.events
    .filter((e) => e.type === "REVALUATION")
    .reduce((sum, e) => sum + Math.max(0, -Number(e.resultAmount ?? 0)), 0);
  const accumulated = round2(posted + writtenDown);
  return { cost, accumulated, bookValue: round2(cost - accumulated) };
}

const ASSET_HISTORY = {
  entries: {
    orderBy: { sequence: "asc" },
    include: { journalEntry: { select: { createdAt: true } } },
  },
  events: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.FixedAssetInclude;

type AssetWithHistory = Prisma.FixedAssetGetPayload<{ include: typeof ASSET_HISTORY }>;

/** Claim an asset that is still in use, with its value in the books today. */
async function lockAsset(tx: Tx, assetId: string) {
  await lockRow(tx, "FixedAsset", assetId);
  const asset = await tx.fixedAsset.findUniqueOrThrow({
    where: { id: assetId },
    include: ASSET_HISTORY,
  });
  if (asset.status === "DISPOSED") {
    throw new UserError(
      "This asset was already disposed of. Reload the page.",
      "Aset ini sudah dilepas. Muat ulang halaman."
    );
  }
  return { asset, ...assetFigures(asset) };
}

/**
 * Record (post) one month's depreciation: Dr depreciation expense / Cr
 * accumulated depreciation. Marks the entry posted; flips the asset to
 * FULLY_DEPRECIATED when the last entry clears.
 */
export async function recordDepreciation(input: {
  entryId: string;
  date?: Date; // defaults to the entry's period date
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const { fixedAssetId } = await tx.depreciationEntry.findUniqueOrThrow({
      where: { id: input.entryId },
      select: { fixedAssetId: true },
    });
    const { asset } = await lockAsset(tx, fixedAssetId);
    const open = asset.entries.filter((e) => e.status !== "POSTED" && Number(e.amount) > 0);
    const month = open.find((e) => e.id === input.entryId);
    if (!month) {
      throw new UserError(
        "This month was already posted, or has nothing to depreciate. Reload the page.",
        "Bulan ini sudah diposting, atau tidak ada yang perlu disusutkan. Muat ulang halaman."
      );
    }
    const amount = Number(month.amount);
    const entry = await createJournalEntry(
      {
        date: input.date ?? month.periodDate,
        sourceType: JournalSourceType.DEPRECIATION,
        reference: asset.reference,
        memo: `Depreciation ${month.sequence} — ${asset.name}`,
        createdById: input.createdById,
        lines: [
          { accountId: asset.expenseAccountId, debit: amount, credit: 0 },
          { accountId: asset.accumulatedAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );
    await tx.depreciationEntry.update({
      where: { id: month.id },
      data: {
        status: "POSTED",
        postedAt: input.date ?? businessToday(),
        journalEntryId: entry.id,
      },
    });
    if (open.length === 1) {
      await tx.fixedAsset.update({
        where: { id: asset.id },
        data: { status: "FULLY_DEPRECIATED" },
      });
    }
  });
}

/**
 * Record what happened to an asset. Its schedule as it was goes into the audit
 * log, which is what makes the step undoable (see `undoLastAssetStep`).
 */
async function recordAssetEvent(
  tx: Tx,
  asset: AssetWithHistory,
  event: {
    type: AssetEventType;
    date: Date;
    amount: number;
    resultAmount?: number;
    note?: string | null;
    journalEntryId: string;
  },
  userId: string
) {
  const { id: eventId } = await tx.assetEvent.create({
    data: { fixedAssetId: asset.id, createdById: userId, ...event },
  });
  await logAudit(
    `ASSET_${event.type}`,
    {
      eventId,
      assetId: asset.id,
      name: asset.name,
      amount: event.amount,
      before: {
        status: asset.status,
        acquisitionCost: Number(asset.acquisitionCost),
        usefulLifeMonths: asset.usefulLifeMonths,
        entries: asset.entries
          .filter((e) => e.status !== "POSTED")
          .map((e) => ({
            sequence: e.sequence,
            periodDate: e.periodDate,
            amount: Number(e.amount),
            bookValueAfter: Number(e.bookValueAfter),
          })),
      },
    },
    userId,
    tx
  );
}

/**
 * Rebuild the asset's months still to be depreciated after its book value changed:
 * spread it (less salvage) over the remaining months plus any extra ones, and
 * continue the sequence after the posted months.
 */
async function rebuildDepreciation(
  tx: Tx,
  asset: AssetWithHistory,
  bookValue: number,
  extraMonths: number,
  from: Date
) {
  const pending = asset.entries.filter((e) => e.status !== "POSTED");
  const lastPosted = asset.entries.filter((e) => e.status === "POSTED").at(-1);
  const months = pending.length + extraMonths;
  const salvage = Number(asset.salvageValue);
  const depreciable = bookValue > salvage;
  if (depreciable && months === 0) {
    throw new UserError(
      "This asset has no months of depreciation left. Enter how many more months it will be used.",
      "Masa susut aset ini sudah habis. Isi berapa bulan lagi aset ini akan dipakai."
    );
  }

  await tx.depreciationEntry.deleteMany({
    where: { fixedAssetId: asset.id, status: { not: "POSTED" } },
  });
  if (depreciable) {
    const next = lastPosted ? addMonths(lastPosted.periodDate, 1) : asset.acquisitionDate;
    const rows = buildDepreciationSchedule({
      acquisitionCost: bookValue,
      salvageValue: salvage,
      usefulLifeMonths: months,
      method: asset.method,
      startDate: pending[0]?.periodDate ?? (from > next ? from : next),
    });
    await tx.depreciationEntry.createMany({
      data: rows.map((row, i) => ({
        ...row,
        fixedAssetId: asset.id,
        sequence: (lastPosted?.sequence ?? 0) + i + 1,
      })),
    });
  }
  // A finished asset that gained value has to show up in the reminders again.
  await tx.fixedAsset.update({
    where: { id: asset.id },
    data: {
      status: depreciable ? "ACTIVE" : "FULLY_DEPRECIATED",
      usefulLifeMonths: asset.usefulLifeMonths + extraMonths,
    },
  });
}

/**
 * Dispose of an asset (sold or destroyed). Derecognizes cost and accumulated
 * depreciation, books the proceeds (if any), and records the gain or loss:
 *   Dr Accumulated depreciation (1510)   accumulated
 *   Dr Cash/bank                         proceeds (if sold)
 *   Dr Loss on disposal (6100)           loss (if book value > proceeds)
 *     Cr Asset cost (1500)               cost
 *     Cr Gain on disposal (4910)         gain (if proceeds > book value)
 * Remaining depreciation stops; the asset is marked DISPOSED.
 */
export async function disposeAsset(input: {
  assetId: string;
  date: Date;
  proceeds: number; // 0 if destroyed / scrapped with no recovery
  cashAccountId?: string | null;
  note?: string | null;
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const { asset, cost, accumulated, bookValue } = await lockAsset(tx, input.assetId);
    const account = await postingAccounts(tx);
    const proceeds = round2(input.proceeds);
    const gainLoss = round2(proceeds - bookValue);

    const lines: JournalLineData[] = [
      { accountId: asset.accumulatedAccountId, debit: accumulated, credit: 0 },
      { accountId: asset.assetAccountId, debit: 0, credit: cost },
    ];
    if (proceeds > 0 && input.cashAccountId) {
      lines.push({ accountId: input.cashAccountId, debit: proceeds, credit: 0 });
    }
    if (gainLoss < 0) lines.push({ accountId: account("disposalLoss"), debit: -gainLoss, credit: 0 });
    if (gainLoss > 0) lines.push({ accountId: account("disposalGain"), debit: 0, credit: gainLoss });

    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_DISPOSAL,
        reference: asset.reference,
        memo: `Asset disposal — ${asset.name}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );
    await tx.depreciationEntry.deleteMany({
      where: { fixedAssetId: asset.id, status: { not: "POSTED" } },
    });
    await tx.fixedAsset.update({
      where: { id: asset.id },
      data: { status: "DISPOSED", disposedAt: input.date },
    });
    await recordAssetEvent(
      tx,
      asset,
      {
        type: "DISPOSAL",
        date: input.date,
        amount: proceeds,
        resultAmount: gainLoss,
        note: input.note?.trim() || null,
        journalEntryId: entry.id,
      },
      input.createdById
    );
  });
}

/**
 * Record a capital improvement that adds to an asset's cost basis:
 *   Dr Asset cost (1500) / Cr cash or payable.
 * The remaining depreciation is re-spread over the remaining life (optionally
 * extended by `extraMonths`) on the higher book value.
 */
export async function improveAsset(input: {
  assetId: string;
  date: Date;
  amount: number;
  fundingAccountId: string;
  extraMonths?: number;
  note?: string | null;
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const { asset, cost, bookValue } = await lockAsset(tx, input.assetId);
    const amount = round2(input.amount);
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_IMPROVEMENT,
        reference: asset.reference,
        memo: `Capital improvement — ${asset.name}`,
        createdById: input.createdById,
        lines: [
          { accountId: asset.assetAccountId, debit: amount, credit: 0 },
          { accountId: input.fundingAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );
    await tx.fixedAsset.update({
      where: { id: asset.id },
      data: { acquisitionCost: round2(cost + amount) },
    });
    await rebuildDepreciation(
      tx,
      asset,
      round2(bookValue + amount),
      input.extraMonths ?? 0,
      input.date
    );
    await recordAssetEvent(
      tx,
      asset,
      {
        type: "IMPROVEMENT",
        date: input.date,
        amount,
        note: input.note?.trim() || null,
        journalEntryId: entry.id,
      },
      input.createdById
    );
  });
}

/**
 * Revalue an asset to a new carrying (book) value.
 *  - Write-up (new > current): Dr Asset (1500) / Cr Revaluation surplus (3200, equity).
 *  - Write-down / impairment (new < current): Dr Impairment loss (6110) / Cr Accumulated depreciation.
 * Remaining depreciation is re-spread over the remaining life on the new value.
 */
export async function revalueAsset(input: {
  assetId: string;
  date: Date;
  newBookValue: number;
  extraMonths?: number;
  note?: string | null;
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const { asset, cost, bookValue } = await lockAsset(tx, input.assetId);
    const account = await postingAccounts(tx);
    const target = round2(input.newBookValue);
    const change = round2(target - bookValue);
    if (change === 0) {
      throw new UserError(
        "The new value is the same as the value in the books, so there is nothing to record.",
        "Nilai barunya sama dengan nilai buku sekarang, jadi tidak ada yang perlu dicatat."
      );
    }
    const amount = Math.abs(change);
    const [debit, credit] =
      change > 0
        ? [asset.assetAccountId, account("revaluationSurplus")]
        : [account("impairmentLoss"), asset.accumulatedAccountId];
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_REVALUATION,
        reference: asset.reference,
        memo: `${change > 0 ? "Revaluation" : "Impairment"} — ${asset.name}`,
        createdById: input.createdById,
        lines: [
          { accountId: debit, debit: amount, credit: 0 },
          { accountId: credit, debit: 0, credit: amount },
        ],
      },
      tx
    );
    if (change > 0) {
      await tx.fixedAsset.update({
        where: { id: asset.id },
        data: { acquisitionCost: round2(cost + change) },
      });
    }
    await rebuildDepreciation(tx, asset, target, input.extraMonths ?? 0, input.date);
    await recordAssetEvent(
      tx,
      asset,
      {
        type: "REVALUATION",
        date: input.date,
        amount: target,
        resultAmount: change,
        note: input.note?.trim() || null,
        journalEntryId: entry.id,
      },
      input.createdById
    );
  });
}

/**
 * The step that was recorded last. It is the only one that can be undone: every
 * later step was worked out from the book value it left behind.
 */
export function lastAssetStep(asset: Pick<AssetWithHistory, "entries" | "events">) {
  const event = asset.events.at(-1);
  const month = asset.entries
    .flatMap((e) => (e.journalEntry ? [{ ...e, at: e.journalEntry.createdAt }] : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .at(-1);
  if (event && (!month || event.createdAt >= month.at)) return { type: event.type, event };
  if (month) return { type: "DEPRECIATION" as const, month };
  return null;
}

/** Undo the last thing recorded on an asset, or delete one nothing happened to. */
export async function undoLastAssetStep(assetId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "FixedAsset", assetId);
    const asset = await tx.fixedAsset.findUniqueOrThrow({
      where: { id: assetId },
      include: ASSET_HISTORY,
    });
    const step = lastAssetStep(asset);
    if (!step && asset.entries.some((e) => e.status === "POSTED")) {
      throw new UserError(
        "The depreciation of this asset is no longer linked to the journal, so it can't be undone here.",
        "Penyusutan aset ini sudah tidak terhubung ke jurnal, jadi tidak bisa dibatalkan di sini."
      );
    }

    const entryId = !step
      ? asset.acquisitionJournalEntryId
      : step.type === "DEPRECIATION"
        ? step.month.journalEntryId
        : step.event.journalEntryId;
    if (entryId) {
      const entry = await tx.journalEntry.findUniqueOrThrow({ where: { id: entryId } });
      await assertPeriodOpen(entry.date, userId, tx);
      await tx.journalEntry.delete({ where: { id: entryId } });
    }

    if (!step) {
      await tx.fixedAsset.delete({ where: { id: assetId } });
    } else if (step.type === "DEPRECIATION") {
      await tx.depreciationEntry.update({
        where: { id: step.month.id },
        data: { status: "PENDING", postedAt: null, journalEntryId: null },
      });
      await tx.fixedAsset.update({ where: { id: assetId }, data: { status: "ACTIVE" } });
    } else {
      const log = await tx.auditLog.findFirst({
        where: { action: `ASSET_${step.type}`, detail: { contains: step.event.id } },
      });
      if (!log) {
        throw new UserError(
          "This was recorded before undo existed, so it can't be undone automatically.",
          "Ini dicatat sebelum ada fitur pembatalan, jadi tidak bisa dibatalkan otomatis."
        );
      }
      const { before } = JSON.parse(log.detail) as {
        before: Pick<Prisma.FixedAssetUpdateInput, "status" | "acquisitionCost" | "usefulLifeMonths"> & {
          entries: Omit<Prisma.DepreciationEntryCreateManyInput, "fixedAssetId">[];
        };
      };
      const { entries, ...figures } = before;
      await tx.depreciationEntry.deleteMany({
        where: { fixedAssetId: assetId, status: { not: "POSTED" } },
      });
      await tx.depreciationEntry.createMany({
        data: entries.map((e) => ({ ...e, fixedAssetId: assetId })),
      });
      await tx.fixedAsset.update({
        where: { id: assetId },
        data: { ...figures, disposedAt: null },
      });
      await tx.assetEvent.delete({ where: { id: step.event.id } });
    }
    await logAudit(
      step ? "UNDO_ASSET_STEP" : "DELETE_ASSET",
      { assetId, name: asset.name, step: step?.type, cost: Number(asset.acquisitionCost) },
      userId,
      tx
    );
    return { deleted: !step };
  });
}

export async function listFixedAssets() {
  const assets = await prisma.fixedAsset.findMany({
    orderBy: { acquisitionDate: "desc" },
    include: {
      assetAccount: { select: { code: true, name: true } },
      entries: { select: { amount: true, status: true, periodDate: true } },
      events: { select: { type: true, resultAmount: true } },
    },
  });
  const today = businessToday();
  return assets.map((a) => {
    const { cost, accumulated, bookValue } = assetFigures(a);
    const dueCount = a.entries.filter((e) => e.status !== "POSTED" && Number(e.amount) > 0 && e.periodDate <= today).length;
    return {
      id: a.id,
      name: a.name,
      category: a.category,
      acquisitionDate: a.acquisitionDate,
      cost,
      accumulatedDepreciation: accumulated,
      bookValue,
      status: a.status,
      assetAccount: a.assetAccount,
      dueCount,
    };
  });
}

export async function getFixedAsset(id: string) {
  return prisma.fixedAsset.findUnique({
    where: { id },
    include: {
      assetAccount: { select: { code: true, name: true } },
      accumulatedAccount: { select: { code: true, name: true } },
      expenseAccount: { select: { code: true, name: true } },
      ...ASSET_HISTORY,
    },
  });
}

// Depreciation entries due (period reached) or overdue and not yet posted —
// for the dashboard reminder.
export async function getDueDepreciation(limit = 8) {
  const entries = await prisma.depreciationEntry.findMany({
    where: { status: "PENDING", amount: { gt: 0 }, periodDate: { lte: businessToday() }, fixedAsset: { status: "ACTIVE" } },
    orderBy: { periodDate: "asc" },
    take: limit,
    include: { fixedAsset: { select: { id: true, name: true } } },
  });
  return entries.map((e) => ({
    id: e.id,
    assetId: e.fixedAsset.id,
    assetName: e.fixedAsset.name,
    sequence: e.sequence,
    amount: Number(e.amount),
    periodDate: e.periodDate,
  }));
}
