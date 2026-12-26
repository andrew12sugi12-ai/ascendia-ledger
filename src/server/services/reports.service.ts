import { prisma } from "@/lib/prisma";
import { AccountType } from "@/generated/prisma";
import { PPN_ACCOUNTS, PPN_EFFECTIVE_RATE } from "@/lib/company";

export type TrialBalanceRow = {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  isLongTerm: boolean;
  totalDebit: number;
  totalCredit: number;
  balance: number;
};

export async function getTrialBalance(asOfDate: Date) {
  const accounts = await prisma.account.findMany({
    orderBy: { code: "asc" },
    include: {
      journalLines: {
        where: { journalEntry: { date: { lte: asOfDate } } },
      },
    },
  });

  const rows: TrialBalanceRow[] = accounts.map((account) => {
    const totalDebit = account.journalLines.reduce((sum, l) => sum + Number(l.debit), 0);
    const totalCredit = account.journalLines.reduce((sum, l) => sum + Number(l.credit), 0);
    const balance =
      account.normalBalance === "DEBIT" ? totalDebit - totalCredit : totalCredit - totalDebit;

    return {
      accountId: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      isLongTerm: account.isLongTerm,
      totalDebit,
      totalCredit,
      balance,
    };
  });

  const totalDebit = rows.reduce((sum, r) => sum + r.totalDebit, 0);
  const totalCredit = rows.reduce((sum, r) => sum + r.totalCredit, 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  return { rows, totalDebit, totalCredit, isBalanced };
}

export async function getIncomeStatement(startDate: Date, endDate: Date) {
  const lines = await prisma.journalLine.findMany({
    where: {
      journalEntry: { date: { gte: startDate, lte: endDate } },
      account: { type: { in: [AccountType.INCOME, AccountType.EXPENSE] } },
    },
    include: { account: true },
  });

  const byAccount = new Map<
    string,
    { code: string; name: string; type: AccountType; category: string; amount: number }
  >();

  for (const line of lines) {
    const key = line.accountId;
    // Category comes from the account's expenseCategory; legacy accounts
    // without one fall back to the 50xx-is-COGS code convention.
    const fallback = line.account.code.startsWith("50") ? "COGS" : "OPERATIONAL";
    const existing = byAccount.get(key) ?? {
      code: line.account.code,
      name: line.account.name,
      type: line.account.type,
      category: line.account.expenseCategory ?? fallback,
      amount: 0,
    };
    // INCOME accounts are normally credit-balance; EXPENSE (incl. COGS) are debit-balance.
    const delta =
      line.account.type === AccountType.INCOME
        ? Number(line.credit) - Number(line.debit)
        : Number(line.debit) - Number(line.credit);
    existing.amount += delta;
    byAccount.set(key, existing);
  }

  const expenseRows = (category: string) =>
    [...byAccount.values()]
      .filter((r) => r.type === AccountType.EXPENSE && r.category === category)
      .sort((a, b) => a.code.localeCompare(b.code));

  const revenueRows = [...byAccount.values()]
    .filter((r) => r.type === AccountType.INCOME)
    .sort((a, b) => a.code.localeCompare(b.code));
  const cogsRows = expenseRows("COGS");
  const operationalRows = expenseRows("OPERATIONAL");
  const fixedRows = expenseRows("FIXED");
  const salesExpenseRows = expenseRows("SALES");
  const otherRows = expenseRows("OTHER");

  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);

  const revenue = sum(revenueRows);
  const cogs = sum(cogsRows);
  const grossProfit = revenue - cogs;
  const operationalTotal = sum(operationalRows);
  const fixedTotal = sum(fixedRows);
  const salesExpenseTotal = sum(salesExpenseRows);
  const otherTotal = sum(otherRows);
  const operatingExpenses = operationalTotal + fixedTotal + salesExpenseTotal + otherTotal;
  const netIncome = grossProfit - operatingExpenses;

  return {
    revenueRows,
    cogsRows,
    operationalRows,
    fixedRows,
    salesExpenseRows,
    otherRows,
    revenue,
    cogs,
    grossProfit,
    operationalTotal,
    fixedTotal,
    salesExpenseTotal,
    otherTotal,
    operatingExpenses,
    netIncome,
  };
}

/**
 * SPT Masa PPN summary for a period: net the output VAT collected on sales
 * (PPN Keluaran, 2210) against the input VAT paid on imports/purchases
 * (PPN Masukan, 1300). A positive net is Kurang Bayar (owed to DJP); a
 * negative net is Lebih Bayar (overpaid — carried forward / compensated).
 *
 * Reads the actual journal movements, so sales returns (which debit 2210)
 * and any input-VAT reversals net out automatically.
 */
export async function getPpnReport(startDate: Date, endDate: Date) {
  const lines = await prisma.journalLine.findMany({
    where: {
      journalEntry: { date: { gte: startDate, lte: endDate } },
      account: { code: { in: [PPN_ACCOUNTS.keluaran, PPN_ACCOUNTS.masukan] } },
    },
    include: { account: { select: { code: true } } },
  });

  let outputCredit = 0; // 2210 credits — VAT charged on sales
  let outputDebit = 0; //  2210 debits — VAT reversed on sales returns
  let inputDebit = 0; //   1300 debits — VAT claimable on imports/purchases
  let inputCredit = 0; //  1300 credits — input VAT reversed

  for (const l of lines) {
    if (l.account.code === PPN_ACCOUNTS.keluaran) {
      outputCredit += Number(l.credit);
      outputDebit += Number(l.debit);
    } else {
      inputDebit += Number(l.debit);
      inputCredit += Number(l.credit);
    }
  }

  const outputVat = outputCredit - outputDebit; // net output VAT (sales less returns)
  const inputVat = inputDebit - inputCredit; //    net input VAT (imports less reversals)
  const netPayable = outputVat - inputVat; //      >0 kurang bayar, <0 lebih bayar

  return {
    outputVat,
    inputVat,
    netPayable,
    outputCredit,
    outputDebit,
    inputDebit,
    inputCredit,
    hasReturns: outputDebit > 0 || inputCredit > 0,
  };
}

export type FakturRow = {
  date: Date;
  faktur: string | null;
  party: string;
  npwp: string | null;
  dpp: number;
  ppn: number;
  isReversal: boolean;
};

/**
 * Daftar Pajak Keluaran — the output-faktur list for the period: every PPN
 * sale (DPP = net goods, PPN = ppnAmount) plus PPN sales returns as negative
 * reversals, so the list reconciles to the net output in getPpnReport.
 */
export async function getPpnOutputDetail(startDate: Date, endDate: Date): Promise<FakturRow[]> {
  const [sales, returns] = await Promise.all([
    prisma.sale.findMany({
      where: { isPpn: true, ppnAmount: { gt: 0 }, date: { gte: startDate, lte: endDate } },
      include: { customer: { select: { name: true, npwp: true } } },
      orderBy: { date: "asc" },
    }),
    prisma.salesReturn.findMany({
      where: { ppnAmount: { gt: 0 }, date: { gte: startDate, lte: endDate } },
      include: { customer: { select: { name: true, npwp: true } } },
      orderBy: { date: "asc" },
    }),
  ]);

  const rows: FakturRow[] = sales.map((s) => ({
    date: s.date,
    faktur: s.fakturNumber,
    party: s.customer.name,
    npwp: s.customer.npwp,
    dpp: Number(s.totalAmount),
    ppn: Number(s.ppnAmount),
    isReversal: false,
  }));
  for (const r of returns) {
    rows.push({
      date: r.date,
      faktur: r.number,
      party: r.customer.name,
      npwp: r.customer.npwp,
      dpp: -Number(r.totalAmount),
      ppn: -Number(r.ppnAmount),
      isReversal: true,
    });
  }
  return rows.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Daftar Pajak Masukan — the input-faktur list for the period: each import
 * with PPN Impor (DPP = Nilai Impor, recovered from the VAT at the effective
 * rate; the PIB number is the crediting document).
 */
export async function getPpnInputDetail(startDate: Date, endDate: Date): Promise<FakturRow[]> {
  const lcs = await prisma.landedCost.findMany({
    where: { ppnImpor: { gt: 0 }, date: { gte: startDate, lte: endDate } },
    include: { purchase: { include: { supplier: { select: { name: true, npwp: true } } } } },
    orderBy: { date: "asc" },
  });
  return lcs.map((lc) => {
    const ppn = Number(lc.ppnImpor);
    return {
      date: lc.date,
      faktur: lc.reference, // PIB / SSPCP number
      party: lc.purchase.supplier.name,
      npwp: lc.purchase.supplier.npwp,
      dpp: Math.round(ppn / PPN_EFFECTIVE_RATE), // Nilai Impor ≈ PPN / 11%
      ppn,
      isReversal: false,
    };
  });
}

const AR_ACCOUNT_CODE = "1100";
const CUSTOMER_ADVANCE_CODE = "2400"; // synthetic presentation line (reclassified from AR)
const isCashBankCode = (code: string) => code.startsWith("10");
// Intangible / non-physical long-term assets (trademarks, goodwill, software
// licences) live in the 16xx code block, split out from tangible fixed assets.
const isIntangibleCode = (code: string) => code.startsWith("16");
const sumBalance = (rows: TrialBalanceRow[]) => rows.reduce((s, r) => s + r.balance, 0);

export async function getBalanceSheet(asOfDate: Date) {
  const trialBalance = await getTrialBalance(asOfDate);

  const assetRows = trialBalance.rows.filter((r) => r.type === AccountType.ASSET);
  const equityRows = trialBalance.rows.filter((r) => r.type === AccountType.EQUITY);

  // Present every asset on its natural (debit-positive) sign so contra-asset
  // accounts — Akumulasi Penyusutan (CREDIT normal) — carry a negative balance
  // and reduce assets, keeping Assets = Liabilities + Equity after depreciation.
  for (const r of assetRows) {
    r.balance = r.totalDebit - r.totalCredit;
  }

  // Assets: current (isLongTerm=false) vs long-term/fixed (isLongTerm=true).
  // Kas & Bank shown as a single summarized line, detail schedule provided below.
  const cashBankRows = assetRows.filter((r) => isCashBankCode(r.code) && r.balance !== 0);
  const cashBankTotal = assetRows
    .filter((r) => isCashBankCode(r.code))
    .reduce((sum, r) => sum + r.balance, 0);

  const otherCurrentAssetRows = assetRows.filter(
    (r) => !isCashBankCode(r.code) && !r.isLongTerm && r.balance !== 0
  );
  // Long-term assets split into tangible fixed assets (15xx etc.) and
  // intangibles (16xx — trademarks, goodwill), shown as separate subsections.
  const longTermAssetRows = assetRows.filter(
    (r) => r.isLongTerm && !isIntangibleCode(r.code) && r.balance !== 0
  );
  const intangibleAssetRows = assetRows.filter(
    (r) => r.isLongTerm && isIntangibleCode(r.code) && r.balance !== 0
  );

  const totalCurrentAssets =
    cashBankTotal + sumBalance(otherCurrentAssetRows);
  const totalLongTermAssets = sumBalance(longTermAssetRows);
  const totalIntangibleAssets = sumBalance(intangibleAssetRows);

  // Liabilities: current vs long-term.
  const liabilityRows = trialBalance.rows.filter(
    (r) => r.type === AccountType.LIABILITY && r.balance !== 0
  );
  const currentLiabilityRows = liabilityRows.filter((r) => !r.isLongTerm);
  const longTermLiabilityRows = liabilityRows.filter((r) => r.isLongTerm);
  const totalCurrentLiabilities = sumBalance(currentLiabilityRows);
  const totalLongTermLiabilities = sumBalance(longTermLiabilityRows);

  // No year-end closing entries in v1: current-period earnings are shown live
  // as an equity line so Assets = Liabilities + Equity always holds.
  const earliestEntry = await prisma.journalEntry.findFirst({ orderBy: { date: "asc" } });
  const startDate = earliestEntry?.date ?? asOfDate;
  const incomeStatement = await getIncomeStatement(startDate, asOfDate);

  const totalEquityAccounts = sumBalance(equityRows);
  const currentEarnings = incomeStatement.netIncome;
  const totalEquity = totalEquityAccounts + currentEarnings;

  // Detail schedules: receivables per customer, payables per supplier.
  const [receivablesRaw, payablesDetail] = await Promise.all([
    getReceivablesByCustomer(),
    getPayablesBySupplier(),
  ]);

  // Reclassify customer credit balances (overpayments / advances) out of AR.
  // A customer whose receipts exceed their invoices is money we owe them — an
  // advance — so it belongs in liabilities as "Uang Muka Pelanggan", not netted
  // against receivables as a negative AR (which hides it from the balance sheet).
  const receivablesDetail = receivablesRaw.filter((c) => c.amount > 0);
  const advancesDetail = receivablesRaw
    .filter((c) => c.amount < 0)
    .map((c) => ({ id: c.id, name: c.name, amount: -c.amount }));
  const customerAdvances = advancesDetail.reduce((s, a) => s + a.amount, 0);

  let customerAdvanceRows: TrialBalanceRow[] = [];
  if (customerAdvances > 0.005) {
    // Gross the AR asset back up by the advance amount so receivables are shown
    // at their true (positive) value, with the advance moved to liabilities.
    const arRow = otherCurrentAssetRows.find((r) => r.code === AR_ACCOUNT_CODE);
    if (arRow) {
      arRow.balance += customerAdvances;
    } else {
      const grossed: TrialBalanceRow = {
        accountId: "synthetic-ar",
        code: AR_ACCOUNT_CODE,
        name: "Piutang Usaha",
        type: AccountType.ASSET,
        isLongTerm: false,
        totalDebit: 0,
        totalCredit: 0,
        balance: customerAdvances,
      };
      otherCurrentAssetRows.push(grossed);
      assetRows.push(grossed);
    }
    customerAdvanceRows = [
      {
        accountId: "synthetic-advance",
        code: CUSTOMER_ADVANCE_CODE,
        name: "Uang Muka Pelanggan",
        type: AccountType.LIABILITY,
        isLongTerm: false,
        totalDebit: 0,
        totalCredit: 0,
        balance: customerAdvances,
      },
    ];
  }

  const currentLiabilityRowsAll = [...currentLiabilityRows, ...customerAdvanceRows];

  // Recompute totals after the reclassification (assets and liabilities both
  // rise by the advance amount, so the sheet stays balanced).
  const totalCurrentAssetsAdj = cashBankTotal + sumBalance(otherCurrentAssetRows);
  const totalAssets = sumBalance(assetRows);
  const totalCurrentLiabilitiesAdj = sumBalance(currentLiabilityRowsAll);
  const totalLiabilities = sumBalance(liabilityRows) + customerAdvances;

  const isBalanced = Math.abs(totalAssets - (totalLiabilities + totalEquity)) < 0.01;

  return {
    cashBankRows,
    cashBankTotal,
    otherCurrentAssetRows,
    longTermAssetRows,
    intangibleAssetRows,
    totalCurrentAssets: totalCurrentAssetsAdj,
    totalLongTermAssets,
    totalIntangibleAssets,
    currentLiabilityRows: currentLiabilityRowsAll,
    longTermLiabilityRows,
    totalCurrentLiabilities: totalCurrentLiabilitiesAdj,
    totalLongTermLiabilities,
    equityRows,
    currentEarnings,
    totalAssets,
    totalLiabilities,
    totalEquity,
    isBalanced,
    receivablesDetail,
    advancesDetail,
    customerAdvances,
    payablesDetail,
  };
}

// Detail schedules for the balance sheet supporting notes.
async function getReceivablesByCustomer() {
  const { listCustomersWithReceivables } = await import(
    "@/server/services/balances.service"
  );
  const rows = await listCustomersWithReceivables();
  return rows
    .filter((c) => c.receivable !== 0)
    .map((c) => ({ id: c.id, name: c.name, amount: c.receivable }))
    .sort((a, b) => b.amount - a.amount);
}

async function getPayablesBySupplier() {
  const { listSuppliersWithPayables } = await import(
    "@/server/services/balances.service"
  );
  const rows = await listSuppliersWithPayables();
  return rows
    .filter((s) => s.payable !== 0)
    .map((s) => ({ id: s.id, name: s.name, amount: s.payable }))
    .sort((a, b) => b.amount - a.amount);
}

// Direct-method cash flow: every journal line touching a Kas/Bank (10xx)
// account, bucketed by what kind of transaction moved the cash.
export async function getCashFlow(startDate: Date, endDate: Date) {
  const cashLines = await prisma.journalLine.findMany({
    where: { account: { type: AccountType.ASSET, code: { startsWith: "10" } } },
    include: { journalEntry: true },
  });

  let openingBalance = 0;
  const buckets = {
    // Operating
    salesReceipts: 0, // cash sales (SALE_REVENUE hitting cash)
    customerReceipts: 0, // pelunasan piutang in
    supplierPayments: 0, // pelunasan hutang out
    purchasePayments: 0, // cash purchases + landed cost out
    expensePayments: 0, // biaya + payroll out
    otherMovements: 0, // manual/adjustment journal entries touching cash
    // Investing
    assetPurchases: 0, // ASSET_ACQUISITION + ASSET_IMPROVEMENT (out)
    assetSales: 0, // ASSET_DISPOSAL (in)
    // Financing
    loanProceeds: 0, // LOAN_DISBURSEMENT (in)
    loanRepayments: 0, // LOAN_PAYMENT / PREPAYMENT / PAYOFF (out)
    ownerCapital: 0, // manual entries whose counterpart is EQUITY (capital in / drawings out)
  };
  // Manual/unclassified cash lines held aside so we can inspect each entry's
  // counterpart account and route capital (EQUITY) movements to Financing.
  const unclassified: { entryId: string; net: number }[] = [];

  for (const line of cashLines) {
    const net = Number(line.debit) - Number(line.credit);
    const date = line.journalEntry.date;

    if (date < startDate) {
      openingBalance += net;
      continue;
    }
    if (date > endDate) continue;

    switch (line.journalEntry.sourceType) {
      // ── Operating ──
      case "SALE_REVENUE":
        buckets.salesReceipts += net;
        break;
      case "SALE_RETURN": // refund out reduces sales receipts
        buckets.salesReceipts += net;
        break;
      case "PAYMENT":
        if (net >= 0) buckets.customerReceipts += net;
        else buckets.supplierPayments += net;
        break;
      case "PURCHASE":
      case "LANDED_COST":
        buckets.purchasePayments += net;
        break;
      case "EXPENSE":
      case "PAYROLL":
        buckets.expensePayments += net;
        break;
      // ── Investing ──
      case "ASSET_ACQUISITION":
      case "ASSET_IMPROVEMENT":
        buckets.assetPurchases += net;
        break;
      case "ASSET_DISPOSAL":
        buckets.assetSales += net;
        break;
      // ── Financing ──
      case "LOAN_DISBURSEMENT":
        buckets.loanProceeds += net;
        break;
      case "LOAN_PAYMENT":
      case "LOAN_PREPAYMENT":
      case "LOAN_PAYOFF":
        buckets.loanRepayments += net;
        break;
      // MANUAL / ADJUSTMENT / ASSEMBLY / non-cash types that still touched cash.
      // Held aside; classified below by their counterpart account.
      default:
        unclassified.push({ entryId: line.journalEntry.id, net });
    }
  }

  // Resolve manual cash movements by their dominant counterpart account:
  //   • EQUITY            → Financing (owner capital injection / drawings)
  //   • long-term ASSET   → Investing (buying/selling a fixed or intangible
  //                         asset booked by hand — e.g. trademark registration)
  //   • anything else     → operating "other movement"
  // This is how a manual capital injection or asset purchase classifies
  // correctly without a dedicated module: book it against the right account.
  if (unclassified.length > 0) {
    const entryIds = [...new Set(unclassified.map((u) => u.entryId))];
    const entries = await prisma.journalEntry.findMany({
      where: { id: { in: entryIds } },
      select: {
        id: true,
        lines: {
          select: {
            debit: true,
            credit: true,
            account: { select: { type: true, code: true, isLongTerm: true } },
          },
        },
      },
    });
    const kindByEntry = new Map<string, "equity" | "ltAsset">();
    for (const e of entries) {
      // Non-cash counterpart lines (cash accounts are ASSET with code "10…").
      const counter = e.lines.filter((l) => !l.account.code.startsWith("10"));
      if (counter.length === 0) continue;
      // Pick the dominant counterpart by absolute amount.
      const dom = counter.reduce((a, b) =>
        Math.abs(Number(b.debit) - Number(b.credit)) > Math.abs(Number(a.debit) - Number(a.credit)) ? b : a
      );
      if (dom.account.type === AccountType.EQUITY) kindByEntry.set(e.id, "equity");
      else if (dom.account.type === AccountType.ASSET && dom.account.isLongTerm)
        kindByEntry.set(e.id, "ltAsset");
    }
    for (const u of unclassified) {
      const kind = kindByEntry.get(u.entryId);
      if (kind === "equity") {
        buckets.ownerCapital += u.net;
      } else if (kind === "ltAsset") {
        // Cash out to acquire the asset → purchase; cash in → disposal proceeds.
        if (u.net < 0) buckets.assetPurchases += u.net;
        else buckets.assetSales += u.net;
      } else {
        buckets.otherMovements += u.net;
      }
    }
  }

  const netOperating =
    buckets.salesReceipts +
    buckets.customerReceipts +
    buckets.supplierPayments +
    buckets.purchasePayments +
    buckets.expensePayments +
    buckets.otherMovements;
  const netInvesting = buckets.assetPurchases + buckets.assetSales;
  const netFinancing = buckets.loanProceeds + buckets.loanRepayments + buckets.ownerCapital;
  const netChange = netOperating + netInvesting + netFinancing;
  const closingBalance = openingBalance + netChange;

  // Closing balance per rekening for the supporting schedule.
  const accounts = await prisma.account.findMany({
    where: { type: AccountType.ASSET, code: { startsWith: "10" } },
    orderBy: { code: "asc" },
    include: {
      journalLines: { where: { journalEntry: { date: { lte: endDate } } } },
    },
  });
  const closingByAccount = accounts
    .map((a) => ({
      code: a.code,
      name: a.name,
      balance: a.journalLines.reduce(
        (sum, l) => sum + Number(l.debit) - Number(l.credit),
        0
      ),
    }))
    .filter((a) => a.balance !== 0);

  return {
    openingBalance,
    ...buckets,
    netOperating,
    netInvesting,
    netFinancing,
    netChange,
    closingBalance,
    closingByAccount,
  };
}

/**
 * Indirect-method reconciliation of operating cash: start from net profit, add
 * back non-cash depreciation & amortization, then adjust for the period's
 * working-capital movements (ΔAR, ΔInventory, ΔAP, Δtax payable, …). The result
 * should tie to the direct method's net operating cash; any residual is shown
 * as a reconciling difference (gains/losses on disposal, interest, etc.).
 */
export async function getCashFlowIndirect(startDate: Date, endDate: Date) {
  const openDate = new Date(startDate.getTime() - 1); // balances just before the period

  const [income, tbOpen, tbClose, direct, depLines] = await Promise.all([
    getIncomeStatement(startDate, endDate),
    getTrialBalance(openDate),
    getTrialBalance(endDate),
    getCashFlow(startDate, endDate),
    // Non-cash P&L charges: depreciation (6090), amortization (6095), impairment (6110).
    prisma.journalLine.findMany({
      where: {
        account: { code: { in: ["6090", "6095", "6110"] } },
        journalEntry: { date: { gte: startDate, lte: endDate } },
      },
      select: { debit: true, credit: true },
    }),
  ]);

  const netIncome = income.netIncome;
  const depreciationAmortization = depLines.reduce(
    (s, l) => s + Number(l.debit) - Number(l.credit),
    0
  );

  // Debit-positive balance, so assets are positive and liabilities negative; the
  // operating cash effect of any working-capital account is the negative of its
  // change (asset up uses cash; liability up frees cash).
  const dp = (r: TrialBalanceRow) => r.totalDebit - r.totalCredit;
  const openByCode = new Map(tbOpen.rows.map((r) => [r.code, r]));

  const workingCapital: { code: string; name: string; effect: number }[] = [];
  for (const r of tbClose.rows) {
    const isCurrentAsset =
      r.type === AccountType.ASSET && !r.isLongTerm && !r.code.startsWith("10");
    const isCurrentLiability = r.type === AccountType.LIABILITY && !r.isLongTerm;
    if (!isCurrentAsset && !isCurrentLiability) continue;
    const open = openByCode.get(r.code);
    const delta = dp(r) - (open ? dp(open) : 0);
    const effect = -delta;
    if (Math.abs(effect) < 0.005) continue;
    workingCapital.push({ code: r.code, name: r.name, effect });
  }

  const workingCapitalTotal = workingCapital.reduce((s, w) => s + w.effect, 0);
  const netOperatingIndirect = netIncome + depreciationAmortization + workingCapitalTotal;
  const netOperatingDirect = direct.netOperating;
  const difference = netOperatingDirect - netOperatingIndirect;

  return {
    netIncome,
    depreciationAmortization,
    workingCapital,
    workingCapitalTotal,
    netOperatingIndirect,
    netOperatingDirect,
    difference,
  };
}
