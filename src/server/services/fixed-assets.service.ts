import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma, type DepreciationMethod } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { buildDepreciationSchedule } from "@/lib/depreciation-schedule";
import { round2 } from "@/lib/loan-schedule";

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

export async function listFixedAssets() {
  const assets = await prisma.fixedAsset.findMany({
    orderBy: { acquisitionDate: "desc" },
    include: {
      assetAccount: { select: { code: true, name: true } },
      entries: { select: { amount: true, status: true, periodDate: true } },
    },
  });
  const now = new Date();
  return assets.map((a) => {
    const cost = Number(a.acquisitionCost);
    const postedDep = a.entries.filter((e) => e.status === "POSTED").reduce((s, e) => s + Number(e.amount), 0);
    const bookValue = round2(cost - postedDep);
    const dueCount = a.entries.filter((e) => e.status !== "POSTED" && Number(e.amount) > 0 && e.periodDate <= now).length;
    return {
      id: a.id,
      name: a.name,
      category: a.category,
      acquisitionDate: a.acquisitionDate,
      cost,
      accumulatedDepreciation: round2(postedDep),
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
