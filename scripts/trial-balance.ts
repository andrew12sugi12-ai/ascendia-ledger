import { PrismaClient, Prisma } from "../src/generated/prisma";

// Ledger integrity check. Verifies two things:
//   1. Every individual journal entry balances (sum of debits = sum of
//      credits within the entry).
//   2. The whole ledger balances (total debits = total credits).
// A healthy double-entry book must satisfy both. Run monthly, or after any
// bulk data operation. Exits non-zero if anything is off, so it can gate a
// deploy or a scheduled job.
//   Run: npm run db:trial-balance

const prisma = new PrismaClient();
const TOLERANCE = new Prisma.Decimal("0.005");

async function main() {
  const agg = await prisma.journalLine.aggregate({
    _sum: { debit: true, credit: true },
  });
  const totalDebit = new Prisma.Decimal(agg._sum.debit ?? 0);
  const totalCredit = new Prisma.Decimal(agg._sum.credit ?? 0);
  const totalDiff = totalDebit.minus(totalCredit);

  const entries = await prisma.journalEntry.findMany({
    select: {
      id: true,
      date: true,
      memo: true,
      reference: true,
      lines: { select: { debit: true, credit: true } },
    },
  });

  const unbalanced: { id: string; date: Date; memo: string | null; diff: string }[] = [];
  for (const e of entries) {
    let d = new Prisma.Decimal(0);
    let c = new Prisma.Decimal(0);
    for (const l of e.lines) {
      d = d.plus(l.debit);
      c = c.plus(l.credit);
    }
    const diff = d.minus(c);
    if (diff.abs().greaterThan(TOLERANCE)) {
      unbalanced.push({ id: e.id, date: e.date, memo: e.memo, diff: diff.toFixed(2) });
    }
  }

  console.log("Trial Balance Integrity Check");
  console.log("=============================");
  console.log(`Total debits : ${totalDebit.toFixed(2)}`);
  console.log(`Total credits: ${totalCredit.toFixed(2)}`);
  console.log(`Difference   : ${totalDiff.toFixed(2)}`);
  console.log(`Journal entries checked: ${entries.length}`);
  console.log("");

  const ledgerOk = totalDiff.abs().lessThanOrEqualTo(TOLERANCE);
  if (ledgerOk && unbalanced.length === 0) {
    console.log("\u2713 BALANCED \u2014 the books are internally consistent.");
    return;
  }

  console.log("\u2717 PROBLEM FOUND:");
  if (!ledgerOk) {
    console.log(`  - Ledger totals do not match (off by ${totalDiff.toFixed(2)}).`);
  }
  if (unbalanced.length > 0) {
    console.log(`  - ${unbalanced.length} unbalanced journal entr(y/ies):`);
    for (const u of unbalanced) {
      const day = new Date(u.date).toISOString().slice(0, 10);
      console.log(`      ${u.id}  ${day}  "${u.memo ?? ""}"  diff ${u.diff}`);
    }
  }
  process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
