import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma, type DepreciationMethod } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";
import { round2, addMonths } from "@/lib/loan-schedule";

// Standard GL accounts for asset lifecycle events (seeded; see migration).
const GAIN_ON_DISPOSAL_CODE = "4910";
const LOSS_ON_DISPOSAL_CODE = "6100";
const IMPAIRMENT_LOSS_CODE = "6110";
const REVALUATION_SURPLUS_CODE = "3200";

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

async function resolveAccountId(tx: Tx, code: string): Promise<string> {
  const a = await tx.account.findUnique({ where: { code }, select: { id: true } });
  if (!a) throw new Error(`Account ${code} not found — run the seed/migration.`);
  return a.id;
}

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
  if (cost <= 0) throw new Error("Acquisition cost must be greater than zero.");
  if (salvage < 0) throw new Error("Salvage value cannot be negative.");
  if (salvage > cost) throw new Error("Salvage value cannot exceed the acquisition cost.");
  if (input.usefulLifeMonths <= 0) throw new Error("Useful life must be at least one month.");
  if (input.postAcquisition && !input.fundingAccountId) {
    throw new Error("Choose the account the asset was paid from.");
  }

  const schedule = buildDepreciationSchedule({
    acquisitionCost: cost,
    salvageValue: salvage,
    usefulLifeMonths: input.usefulLifeMonths,
    method: input.method,
    startDate: input.acquisitionDate,
  });

  return prisma.$transaction(async (tx) => {
    const asset = await tx.fixedAsset.create({
      data: {
        name: input.name.trim(),
        category: input.category?.trim() || null,
        reference: input.reference?.trim() || null,
        acquisitionDate: input.acquisitionDate,
        acquisitionCost: new Prisma.Decimal(cost),
        salvageValue: new Prisma.Decimal(salvage),
        usefulLifeMonths: input.usefulLifeMonths,
        method: input.method,
        assetAccountId: input.assetAccountId,
        accumulatedAccountId: input.accumulatedAccountId,
        expenseAccountId: input.expenseAccountId,
        notes: input.notes?.trim() || null,
        createdById: input.createdById,
        entries: {
          create: schedule.map((s) => ({
            sequence: s.sequence,
            periodDate: s.periodDate,
            amount: new Prisma.Decimal(s.amount),
            bookValueAfter: new Prisma.Decimal(s.bookValueAfter),
          })),
        },
      },
    });

    if (input.postAcquisition && input.fundingAccountId) {
      const je = await createJournalEntry(
        {
          date: input.acquisitionDate,
          sourceType: JournalSourceType.ASSET_ACQUISITION,
          reference: input.reference ?? null,
          memo: `Asset acquisition — ${input.name}`,
          createdById: input.createdById,
          lines: [
            { accountId: input.assetAccountId, debit: cost, credit: 0 },
            { accountId: input.fundingAccountId, debit: 0, credit: cost },
          ],
        },
        tx
      );
      await tx.fixedAsset.update({ where: { id: asset.id }, data: { acquisitionJournalEntryId: je.id } });
    }

    return { assetId: asset.id };
  });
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
}): Promise<{ journalEntryId: string; fullyDepreciated: boolean }> {
  return prisma.$transaction(async (tx) => {
    const entry = await tx.depreciationEntry.findUnique({
      where: { id: input.entryId },
      include: { fixedAsset: true },
    });
    if (!entry) throw new Error("Depreciation entry not found.");
    if (entry.status === "POSTED") throw new Error("This depreciation is already posted.");
    const amount = Number(entry.amount);
    if (amount <= 0) throw new Error("This period has no depreciation to post.");

    const je = await createJournalEntry(
      {
        date: input.date ?? entry.periodDate,
        sourceType: JournalSourceType.DEPRECIATION,
        reference: entry.fixedAsset.reference ?? null,
        memo: `Depreciation ${entry.sequence} — ${entry.fixedAsset.name}`,
        createdById: input.createdById,
        lines: [
          { accountId: entry.fixedAsset.expenseAccountId, debit: amount, credit: 0 },
          { accountId: entry.fixedAsset.accumulatedAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );

    await tx.depreciationEntry.update({
      where: { id: entry.id },
      data: { status: "POSTED", postedAt: input.date ?? new Date(), journalEntryId: je.id },
    });

    const remaining = await tx.depreciationEntry.count({
      where: { fixedAssetId: entry.fixedAssetId, status: { not: "POSTED" }, amount: { gt: 0 } },
    });
    const fullyDepreciated = remaining === 0;
    if (fullyDepreciated) {
      await tx.fixedAsset.update({ where: { id: entry.fixedAssetId }, data: { status: "FULLY_DEPRECIATED" } });
    }

    return { journalEntryId: je.id, fullyDepreciated };
  });
}

// Accumulated 1510 for one asset = posted depreciation + any impairment
// write-downs (which also credit accumulated depreciation but have no
// depreciation entry). Used wherever net book value is derived.
function impairmentTotal(events: { type: string; resultAmount: unknown }[]): number {
  return events
    .filter((e) => e.type === "REVALUATION" && e.resultAmount != null && Number(e.resultAmount) < 0)
    .reduce((s, e) => s - Number(e.resultAmount), 0);
}

// Rebuild the asset's PENDING depreciation entries after its book value
// changes (improvement / revaluation / impairment): spread `newBookValue`
// (less salvage) over the remaining periods (plus any extra months added),
// keeping the monthly cadence and continuing the sequence after posted rows.
async function regenerateRemainingDepreciation(
  tx: Tx,
  asset: { id: string; salvageValue: unknown; method: "STRAIGHT_LINE" | "DECLINING_BALANCE"; usefulLifeMonths: number },
  newBookValue: number,
  extraMonths: number
) {
  const pending = await tx.depreciationEntry.findMany({
    where: { fixedAssetId: asset.id, status: "PENDING" },
    orderBy: { sequence: "asc" },
    select: { periodDate: true },
  });
  const remainingCount = pending.length + Math.max(0, extraMonths);
  const startDate = pending[0]?.periodDate ?? addMonths(new Date(), 1);

  await tx.depreciationEntry.deleteMany({ where: { fixedAssetId: asset.id, status: "PENDING" } });
  if (extraMonths > 0) {
    await tx.fixedAsset.update({ where: { id: asset.id }, data: { usefulLifeMonths: asset.usefulLifeMonths + extraMonths } });
  }

  const salvage = Number(asset.salvageValue);
  if (remainingCount <= 0 || newBookValue - salvage <= 0) return;

  const rows = buildDepreciationSchedule({
    acquisitionCost: newBookValue,
    salvageValue: salvage,
    usefulLifeMonths: remainingCount,
    method: asset.method,
    startDate,
  });
  const posted = await tx.depreciationEntry.findMany({
    where: { fixedAssetId: asset.id, status: "POSTED" },
    select: { sequence: true },
  });
  const maxSeq = posted.reduce((m, e) => Math.max(m, e.sequence), 0);
  await tx.depreciationEntry.createMany({
    data: rows.map((r, idx) => ({
      fixedAssetId: asset.id,
      sequence: maxSeq + idx + 1,
      periodDate: r.periodDate,
      amount: new Prisma.Decimal(r.amount),
      bookValueAfter: new Prisma.Decimal(r.bookValueAfter),
    })),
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
}): Promise<{ journalEntryId: string; gainLoss: number; bookValue: number }> {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.fixedAsset.findUnique({
      where: { id: input.assetId },
      include: { entries: { where: { status: "POSTED" }, select: { amount: true } }, events: { select: { type: true, resultAmount: true } } },
    });
    if (!asset) throw new Error("Asset not found.");
    if (asset.status === "DISPOSED") throw new Error("This asset is already disposed.");

    const cost = Number(asset.acquisitionCost);
    const postedDep = asset.entries.reduce((s, e) => s + Number(e.amount), 0);
    const accumulated = round2(postedDep + impairmentTotal(asset.events));
    const nbv = round2(cost - accumulated);
    const proceeds = round2(input.proceeds);
    if (proceeds < 0) throw new Error("Proceeds cannot be negative.");
    if (proceeds > 0 && !input.cashAccountId) throw new Error("Choose the account the sale proceeds landed in.");
    const gainLoss = round2(proceeds - nbv);

    const lines: { accountId: string; debit: number; credit: number }[] = [];
    if (accumulated > 0) lines.push({ accountId: asset.accumulatedAccountId, debit: accumulated, credit: 0 });
    if (proceeds > 0 && input.cashAccountId) lines.push({ accountId: input.cashAccountId, debit: proceeds, credit: 0 });
    if (gainLoss < 0) lines.push({ accountId: await resolveAccountId(tx, LOSS_ON_DISPOSAL_CODE), debit: -gainLoss, credit: 0 });
    lines.push({ accountId: asset.assetAccountId, debit: 0, credit: cost });
    if (gainLoss > 0) lines.push({ accountId: await resolveAccountId(tx, GAIN_ON_DISPOSAL_CODE), debit: 0, credit: gainLoss });

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_DISPOSAL,
        reference: asset.reference ?? null,
        memo: `Asset disposal — ${asset.name}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    await tx.depreciationEntry.deleteMany({ where: { fixedAssetId: asset.id, status: "PENDING" } });
    await tx.fixedAsset.update({ where: { id: asset.id }, data: { status: "DISPOSED", disposedAt: input.date } });
    await tx.assetEvent.create({
      data: {
        fixedAssetId: asset.id,
        type: "DISPOSAL",
        date: input.date,
        amount: new Prisma.Decimal(proceeds),
        resultAmount: new Prisma.Decimal(gainLoss),
        note: input.note?.trim() || null,
        journalEntryId: je.id,
        createdById: input.createdById,
      },
    });

    return { journalEntryId: je.id, gainLoss, bookValue: nbv };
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
}): Promise<{ journalEntryId: string }> {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.fixedAsset.findUnique({
      where: { id: input.assetId },
      include: { entries: { where: { status: "POSTED" }, select: { amount: true } }, events: { select: { type: true, resultAmount: true } } },
    });
    if (!asset) throw new Error("Asset not found.");
    if (asset.status === "DISPOSED") throw new Error("This asset is disposed.");
    const amount = round2(input.amount);
    if (amount <= 0) throw new Error("Improvement amount must be greater than zero.");
    if (!input.fundingAccountId) throw new Error("Choose the account the improvement was paid from.");

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_IMPROVEMENT,
        reference: asset.reference ?? null,
        memo: `Capital improvement — ${asset.name}`,
        createdById: input.createdById,
        lines: [
          { accountId: asset.assetAccountId, debit: amount, credit: 0 },
          { accountId: input.fundingAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );

    const newCost = round2(Number(asset.acquisitionCost) + amount);
    await tx.fixedAsset.update({ where: { id: asset.id }, data: { acquisitionCost: new Prisma.Decimal(newCost) } });

    const postedDep = asset.entries.reduce((s, e) => s + Number(e.amount), 0);
    const accumulated = round2(postedDep + impairmentTotal(asset.events));
    const newBookValue = round2(newCost - accumulated);
    await regenerateRemainingDepreciation(tx, asset, newBookValue, input.extraMonths ?? 0);

    await tx.assetEvent.create({
      data: {
        fixedAssetId: asset.id,
        type: "IMPROVEMENT",
        date: input.date,
        amount: new Prisma.Decimal(amount),
        note: input.note?.trim() || null,
        journalEntryId: je.id,
        createdById: input.createdById,
      },
    });
    return { journalEntryId: je.id };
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
  note?: string | null;
  createdById: string;
}): Promise<{ journalEntryId: string; delta: number }> {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.fixedAsset.findUnique({
      where: { id: input.assetId },
      include: { entries: { where: { status: "POSTED" }, select: { amount: true } }, events: { select: { type: true, resultAmount: true } } },
    });
    if (!asset) throw new Error("Asset not found.");
    if (asset.status === "DISPOSED") throw new Error("This asset is disposed.");

    const cost = Number(asset.acquisitionCost);
    const postedDep = asset.entries.reduce((s, e) => s + Number(e.amount), 0);
    const accumulated = round2(postedDep + impairmentTotal(asset.events));
    const currentNbv = round2(cost - accumulated);
    const target = round2(input.newBookValue);
    if (target < 0) throw new Error("New carrying value cannot be negative.");
    const delta = round2(target - currentNbv);
    if (delta === 0) throw new Error("New carrying value equals the current book value — nothing to post.");

    let lines: { accountId: string; debit: number; credit: number }[];
    if (delta > 0) {
      lines = [
        { accountId: asset.assetAccountId, debit: delta, credit: 0 },
        { accountId: await resolveAccountId(tx, REVALUATION_SURPLUS_CODE), debit: 0, credit: delta },
      ];
    } else {
      const writeDown = -delta;
      lines = [
        { accountId: await resolveAccountId(tx, IMPAIRMENT_LOSS_CODE), debit: writeDown, credit: 0 },
        { accountId: asset.accumulatedAccountId, debit: 0, credit: writeDown },
      ];
    }

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.ASSET_REVALUATION,
        reference: asset.reference ?? null,
        memo: `${delta > 0 ? "Revaluation" : "Impairment"} — ${asset.name}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    if (delta > 0) {
      await tx.fixedAsset.update({ where: { id: asset.id }, data: { acquisitionCost: new Prisma.Decimal(round2(cost + delta)) } });
    }
    await regenerateRemainingDepreciation(tx, asset, target, 0);

    await tx.assetEvent.create({
      data: {
        fixedAssetId: asset.id,
        type: "REVALUATION",
        date: input.date,
        amount: new Prisma.Decimal(target),
        resultAmount: new Prisma.Decimal(delta),
        note: input.note?.trim() || null,
        journalEntryId: je.id,
        createdById: input.createdById,
      },
    });
    return { journalEntryId: je.id, delta };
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
  const now = new Date();
  return assets.map((a) => {
    const cost = Number(a.acquisitionCost);
    const postedDep = a.entries.filter((e) => e.status === "POSTED").reduce((s, e) => s + Number(e.amount), 0);
    const accumulated = round2(postedDep + impairmentTotal(a.events));
    const bookValue = round2(cost - accumulated);
    const dueCount = a.entries.filter((e) => e.status !== "POSTED" && Number(e.amount) > 0 && e.periodDate <= now).length;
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
      entries: { orderBy: { sequence: "asc" } },
      events: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
    },
  });
}

// Depreciation entries due (period reached) or overdue and not yet posted —
// for the dashboard reminder.
export async function getDueDepreciation(limit = 8) {
  const now = new Date();
  const entries = await prisma.depreciationEntry.findMany({
    where: { status: "PENDING", amount: { gt: 0 }, periodDate: { lte: now }, fixedAsset: { status: "ACTIVE" } },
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
