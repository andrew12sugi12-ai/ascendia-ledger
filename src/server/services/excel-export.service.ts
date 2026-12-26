import ExcelJS from "exceljs";
import {
  getIncomeStatement,
  getBalanceSheet,
  getCashFlow,
  getCashFlowIndirect,
} from "@/server/services/reports.service";
import { getAnalytics } from "@/server/services/analytics.service";
import { getCustomerLedger } from "@/server/services/balances.service";

/**
 * Server-side Excel export for the monthly reports. Generic, formal styling
 * (Calibri, neutral grey headers, gridlines on, IDR formatting). Mirrors the
 * approved mock. Builds either one report or a combined 5-sheet workbook.
 */

const FONT = "Calibri";
const IDR = '"Rp" #,##0;("Rp" #,##0);"-"';
const PCT = "0.0%";

const C = {
  white: "FFFFFFFF",
  black: "FF000000",
  hdr: "FF404040",
  band: "FFD9D9D9",
  mute: "FF595959",
};

type Rows = Array<
  | { kind: "sec"; label: string }
  | { kind: "ln"; label: string; val: number }
  | { kind: "tot" | "dbl"; label: string; val: number }
>;

function fmtDMY(d: Date) {
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function banner(ws: ExcelJS.Worksheet, company: string, title: string, period: string, cols = 2) {
  const last = String.fromCharCode(64 + cols);
  ws.mergeCells(`A1:${last}1`);
  ws.mergeCells(`A2:${last}2`);
  ws.mergeCells(`A3:${last}3`);
  const rows: Array<[number, string, number, boolean]> = [
    [1, company, 16, true],
    [2, title, 11, true],
    [3, period, 10, false],
  ];
  for (const [r, text, size, bold] of rows) {
    const cell = ws.getCell(`A${r}`);
    cell.value = text;
    cell.font = { name: FONT, size, bold, color: { argb: C.white } };
    cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
    for (let c = 1; c <= cols; c++) {
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.hdr } };
    }
  }
  ws.getRow(1).height = 24;
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 16;
}

/** Writes a label/value statement (sections, lines, subtotals, grand totals). */
function statement(ws: ExcelJS.Worksheet, rows: Rows, startRow = 5) {
  ws.columns = [{ width: 46 }, { width: 22 }];
  ws.views = [{ showGridLines: true, state: "frozen", ySplit: 4 }];
  let r = startRow;
  for (const row of rows) {
    const labelCell = ws.getCell(r, 1);
    const valCell = ws.getCell(r, 2);
    labelCell.value = row.label;
    if (row.kind === "sec") {
      labelCell.font = { name: FONT, size: 10, bold: true, color: { argb: C.black } };
      labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
      valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
    } else if (row.kind === "ln") {
      labelCell.font = { name: FONT, size: 11, color: { argb: C.black } };
      labelCell.alignment = { indent: 2 };
      valCell.value = row.val;
      valCell.numFmt = IDR;
      valCell.font = { name: FONT, size: 11, color: { argb: C.black } };
      valCell.alignment = { horizontal: "right" };
    } else {
      labelCell.font = { name: FONT, size: 11, bold: true, color: { argb: C.black } };
      valCell.value = row.val;
      valCell.numFmt = IDR;
      valCell.font = { name: FONT, size: 11, bold: true, color: { argb: C.black } };
      valCell.alignment = { horizontal: "right" };
      const border: Partial<ExcelJS.Borders> =
        row.kind === "dbl"
          ? { top: { style: "thin", color: { argb: C.black } }, bottom: { style: "double", color: { argb: C.black } } }
          : { top: { style: "thin", color: { argb: C.black } } };
      labelCell.border = border;
      valCell.border = border;
    }
    r++;
  }
  return r;
}

/** Writes a statement block into an arbitrary label/value column pair — used to
 *  place Assets and Liabilities+Equity side by side on one sheet. */
function sideBlock(
  ws: ExcelJS.Worksheet,
  rows: Rows,
  labelCol: number,
  valCol: number,
  startRow: number
) {
  let r = startRow;
  for (const row of rows) {
    const labelCell = ws.getCell(r, labelCol);
    const valCell = ws.getCell(r, valCol);
    labelCell.value = row.label;
    if (row.kind === "sec") {
      labelCell.font = { name: FONT, size: 10, bold: true, color: { argb: C.black } };
      labelCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
      valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
    } else if (row.kind === "ln") {
      labelCell.font = { name: FONT, size: 11, color: { argb: C.black } };
      labelCell.alignment = { indent: 2 };
      valCell.value = row.val;
      valCell.numFmt = IDR;
      valCell.font = { name: FONT, size: 11, color: { argb: C.black } };
      valCell.alignment = { horizontal: "right" };
    } else {
      labelCell.font = { name: FONT, size: 11, bold: true, color: { argb: C.black } };
      valCell.value = row.val;
      valCell.numFmt = IDR;
      valCell.font = { name: FONT, size: 11, bold: true, color: { argb: C.black } };
      valCell.alignment = { horizontal: "right" };
      const border: Partial<ExcelJS.Borders> =
        row.kind === "dbl"
          ? { top: { style: "thin", color: { argb: C.black } }, bottom: { style: "double", color: { argb: C.black } } }
          : { top: { style: "thin", color: { argb: C.black } } };
      labelCell.border = border;
      valCell.border = border;
    }
    r++;
  }
  return r;
}

// ---------- individual sheets ----------

export async function addIncomeSheet(wb: ExcelJS.Workbook, company: string, start: Date, end: Date) {
  const d = await getIncomeStatement(start, end);
  const ws = wb.addWorksheet("Laba Rugi");
  banner(ws, company, "Laporan Laba Rugi", `${fmtDMY(start)} — ${fmtDMY(end)}`);
  const rows: Rows = [{ kind: "sec", label: "PENDAPATAN" }];
  for (const x of d.revenueRows) rows.push({ kind: "ln", label: x.name, val: x.amount });
  rows.push({ kind: "tot", label: "Total Pendapatan", val: d.revenue });
  rows.push({ kind: "sec", label: "BEBAN POKOK PENJUALAN" });
  for (const x of d.cogsRows) rows.push({ kind: "ln", label: x.name, val: x.amount });
  rows.push({ kind: "tot", label: "Total Beban Pokok", val: d.cogs });
  rows.push({ kind: "tot", label: "LABA KOTOR", val: d.grossProfit });
  const opGroups: Array<[string, typeof d.operationalRows]> = [
    ["BEBAN OPERASIONAL", d.operationalRows],
    ["BEBAN TETAP", d.fixedRows],
    ["BEBAN PENJUALAN", d.salesExpenseRows],
    ["BEBAN LAIN-LAIN", d.otherRows],
  ];
  for (const [label, group] of opGroups) {
    if (group.length === 0) continue;
    rows.push({ kind: "sec", label });
    for (const x of group) rows.push({ kind: "ln", label: x.name, val: x.amount });
  }
  rows.push({ kind: "tot", label: "Total Beban Operasional", val: d.operatingExpenses });
  rows.push({ kind: "dbl", label: "LABA BERSIH", val: d.netIncome });
  statement(ws, rows);
  return ws;
}

export async function addBalanceSheet(wb: ExcelJS.Workbook, company: string, asOf: Date) {
  const d = await getBalanceSheet(asOf);
  const ws = wb.addWorksheet("Neraca");
  banner(ws, company, "Neraca (Balance Sheet)", `Per ${fmtDMY(asOf)}`, 5);
  // Two-sided "account form": Assets on the left (cols A/B), Liabilities &
  // Equity on the right (cols D/E), with column C as a spacer gutter.
  ws.columns = [{ width: 42 }, { width: 20 }, { width: 3 }, { width: 42 }, { width: 20 }];
  ws.views = [{ showGridLines: true, state: "frozen", ySplit: 4 }];

  // Left column — Assets.
  const assets: Rows = [{ kind: "sec", label: "ASET LANCAR" }];
  for (const x of d.cashBankRows) assets.push({ kind: "ln", label: x.name, val: x.balance });
  for (const x of d.otherCurrentAssetRows) assets.push({ kind: "ln", label: x.name, val: x.balance });
  assets.push({ kind: "tot", label: "Total Aset Lancar", val: d.totalCurrentAssets });
  if (d.longTermAssetRows.length) {
    assets.push({ kind: "sec", label: "ASET TIDAK LANCAR" });
    for (const x of d.longTermAssetRows) assets.push({ kind: "ln", label: x.name, val: x.balance });
    assets.push({ kind: "tot", label: "Total Aset Tidak Lancar", val: d.totalLongTermAssets });
  }
  if (d.intangibleAssetRows.length) {
    assets.push({ kind: "sec", label: "ASET TAK BERWUJUD" });
    for (const x of d.intangibleAssetRows) assets.push({ kind: "ln", label: x.name, val: x.balance });
    assets.push({ kind: "tot", label: "Total Aset Tak Berwujud", val: d.totalIntangibleAssets });
  }
  assets.push({ kind: "dbl", label: "TOTAL ASET", val: d.totalAssets });

  // Right column — Liabilities & Equity.
  const claims: Rows = [{ kind: "sec", label: "LIABILITAS" }];
  for (const x of d.currentLiabilityRows) claims.push({ kind: "ln", label: x.name, val: x.balance });
  for (const x of d.longTermLiabilityRows) claims.push({ kind: "ln", label: x.name, val: x.balance });
  claims.push({ kind: "tot", label: "Total Liabilitas", val: d.totalLiabilities });
  claims.push({ kind: "sec", label: "EKUITAS" });
  for (const x of d.equityRows) claims.push({ kind: "ln", label: x.name, val: x.balance });
  claims.push({ kind: "ln", label: "Laba Periode Berjalan", val: d.currentEarnings });
  claims.push({ kind: "tot", label: "Total Ekuitas", val: d.totalEquity });
  claims.push({ kind: "dbl", label: "TOTAL LIABILITAS & EKUITAS", val: d.totalLiabilities + d.totalEquity });

  const startRow = 5;
  sideBlock(ws, assets, 1, 2, startRow);
  sideBlock(ws, claims, 4, 5, startRow);
  return ws;
}

export async function addCashFlowSheet(wb: ExcelJS.Workbook, company: string, start: Date, end: Date) {
  const [d, ind] = await Promise.all([getCashFlow(start, end), getCashFlowIndirect(start, end)]);
  const ws = wb.addWorksheet("Arus Kas");
  banner(ws, company, "Laporan Arus Kas", `${fmtDMY(start)} — ${fmtDMY(end)}`);
  const rows: Rows = [
    { kind: "tot", label: "Saldo Kas Awal", val: d.openingBalance },
    { kind: "sec", label: "ARUS KAS DARI OPERASI" },
    { kind: "ln", label: "Penjualan Tunai", val: d.salesReceipts },
    { kind: "ln", label: "Penerimaan dari Pelanggan", val: d.customerReceipts },
    { kind: "ln", label: "Pembayaran ke Pemasok", val: d.supplierPayments },
    { kind: "ln", label: "Pembayaran Pembelian", val: d.purchasePayments },
    { kind: "ln", label: "Pembayaran Beban & Gaji", val: d.expensePayments },
    ...(d.otherMovements !== 0
      ? ([{ kind: "ln", label: "Mutasi Lain (jurnal manual)", val: d.otherMovements }] as Rows)
      : ([] as Rows)),
    { kind: "tot", label: "Kas Bersih dari Operasi", val: d.netOperating },
    { kind: "sec", label: "ARUS KAS DARI INVESTASI" },
    { kind: "ln", label: "Pembelian Aset Tetap", val: d.assetPurchases },
    { kind: "ln", label: "Hasil Penjualan Aset", val: d.assetSales },
    { kind: "tot", label: "Kas Bersih dari Investasi", val: d.netInvesting },
    { kind: "sec", label: "ARUS KAS DARI PENDANAAN" },
    { kind: "ln", label: "Penerimaan Pinjaman", val: d.loanProceeds },
    { kind: "ln", label: "Pembayaran Pinjaman", val: d.loanRepayments },
    ...(d.ownerCapital !== 0
      ? ([{ kind: "ln", label: "Modal Pemilik (setoran/penarikan)", val: d.ownerCapital }] as Rows)
      : ([] as Rows)),
    { kind: "tot", label: "Kas Bersih dari Pendanaan", val: d.netFinancing },
    { kind: "tot", label: "Kenaikan (Penurunan) Kas", val: d.netChange },
    { kind: "dbl", label: "SALDO KAS AKHIR", val: d.closingBalance },
    // Indirect-method reconciliation of operating cash.
    { kind: "sec", label: "REKONSILIASI KAS OPERASI (METODE TIDAK LANGSUNG)" },
    { kind: "ln", label: "Laba Bersih Periode", val: ind.netIncome },
    { kind: "ln", label: "Penyusutan & Amortisasi", val: ind.depreciationAmortization },
    ...ind.workingCapital.map(
      (w) => ({ kind: "ln", label: w.name, val: w.effect }) as Rows[number]
    ),
    { kind: "tot", label: "Kas Bersih dari Operasi", val: ind.netOperatingIndirect },
    ...(Math.abs(ind.difference) >= 0.01
      ? ([{ kind: "ln", label: "Selisih Rekonsiliasi", val: ind.difference }] as Rows)
      : ([] as Rows)),
  ];
  statement(ws, rows);
  return ws;
}

export async function addPerformanceSheet(wb: ExcelJS.Workbook, company: string, start: Date, end: Date) {
  const d = await getAnalytics(start, end);
  const ws = wb.addWorksheet("Kinerja");
  banner(ws, company, "Kinerja Penjualan", `${fmtDMY(start)} — ${fmtDMY(end)}`, 7);
  ws.columns = [{ width: 22 }, { width: 10 }, { width: 10 }, { width: 18 }, { width: 16 }, { width: 10 }, { width: 12 }];
  ws.views = [{ showGridLines: true, state: "frozen", ySplit: 5 }];
  const head = ["Salesman", "Toko", "Faktur", "Pendapatan", "Laba Kotor", "Margin", "Pencapaian"];
  const hr = 5;
  head.forEach((h, i) => {
    const cell = ws.getCell(hr, i + 1);
    cell.value = h;
    cell.font = { name: FONT, size: 11, bold: true, color: { argb: C.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.hdr } };
    cell.alignment = { horizontal: i > 1 ? "right" : "left" };
  });
  let r = hr + 1;
  const firstData = r;
  const rows = [
    ...d.salesmanPerformance,
    // Sales without a salesman, so that the column adds up to all sales.
    ...(d.noSalesman.invoices > 0
      ? [{ ...d.noSalesman, name: "Tanpa salesman", tokoCount: null, attainmentPct: null }]
      : []),
  ];
  for (const s of rows) {
    ws.getCell(r, 1).value = s.name;
    ws.getCell(r, 1).font = { name: FONT, size: 11 };
    ws.getCell(r, 2).value = s.tokoCount;
    ws.getCell(r, 3).value = s.invoices;
    ws.getCell(r, 4).value = s.revenue;
    ws.getCell(r, 5).value = s.grossProfit;
    ws.getCell(r, 6).value = s.marginPct / 100;
    ws.getCell(r, 7).value = s.attainmentPct === null ? null : s.attainmentPct / 100;
    ws.getCell(r, 4).numFmt = IDR;
    ws.getCell(r, 5).numFmt = IDR;
    ws.getCell(r, 6).numFmt = PCT;
    ws.getCell(r, 7).numFmt = PCT;
    const attained = s.attainmentPct !== null && s.attainmentPct >= 100;
    for (let c = 2; c <= 7; c++) ws.getCell(r, c).alignment = { horizontal: "right" };
    ws.getCell(r, 7).font = { name: FONT, size: 11, bold: attained };
    r++;
  }
  const lastData = r - 1;
  if (rows.length) {
    ws.getCell(r, 1).value = "TOTAL";
    ws.getCell(r, 1).font = { name: FONT, size: 11, bold: true };
    ws.getCell(r, 2).value = { formula: `SUM(B${firstData}:B${lastData})` };
    ws.getCell(r, 3).value = { formula: `SUM(C${firstData}:C${lastData})` };
    ws.getCell(r, 4).value = { formula: `SUM(D${firstData}:D${lastData})` };
    ws.getCell(r, 5).value = { formula: `SUM(E${firstData}:E${lastData})` };
    ws.getCell(r, 4).numFmt = IDR;
    ws.getCell(r, 5).numFmt = IDR;
    for (let c = 2; c <= 5; c++) {
      ws.getCell(r, c).font = { name: FONT, size: 11, bold: true };
      ws.getCell(r, c).alignment = { horizontal: "right" };
      ws.getCell(r, c).border = { top: { style: "thin", color: { argb: C.black } } };
    }
    ws.getCell(r, 1).border = { top: { style: "thin", color: { argb: C.black } } };
  }
  return ws;
}

function addSummarySheet(
  wb: ExcelJS.Workbook,
  company: string,
  start: Date,
  end: Date,
  k: { revenue: number; grossProfit: number; netIncome: number; receivable: number; cashEnd: number }
) {
  const ws = wb.addWorksheet("Ringkasan");
  ws.columns = [{ width: 3 }, { width: 34 }, { width: 22 }, { width: 26 }];
  ws.views = [{ showGridLines: true }];
  banner(ws, company, "Laporan Bulanan — Ringkasan", `Periode: ${fmtDMY(start)} — ${fmtDMY(end)}`, 4);
  let r = 5;
  ws.getCell(r, 2).value = "Ikhtisar Bulan Ini";
  ws.getCell(r, 2).font = { name: FONT, size: 12, bold: true };
  r++;
  const margin = k.revenue > 0 ? (k.grossProfit / k.revenue) * 100 : 0;
  const niMargin = k.revenue > 0 ? (k.netIncome / k.revenue) * 100 : 0;
  const kpis: Array<[string, number, string]> = [
    ["Pendapatan", k.revenue, ""],
    ["Laba Kotor", k.grossProfit, `Margin ${margin.toFixed(1)}%`],
    ["Laba Bersih", k.netIncome, `Margin ${niMargin.toFixed(1)}%`],
    ["Piutang Usaha", k.receivable, ""],
    ["Kas & Bank (akhir)", k.cashEnd, ""],
  ];
  for (const [label, val, sub] of kpis) {
    ws.getCell(r, 2).value = label;
    ws.getCell(r, 2).font = { name: FONT, size: 11, bold: true };
    ws.getCell(r, 3).value = val;
    ws.getCell(r, 3).numFmt = IDR;
    ws.getCell(r, 3).font = { name: FONT, size: 11, bold: true };
    ws.getCell(r, 3).alignment = { horizontal: "right" };
    ws.getCell(r, 4).value = sub;
    ws.getCell(r, 4).font = { name: FONT, size: 10, italic: true, color: { argb: C.mute } };
    r++;
  }
  r++;
  ws.getCell(r, 2).value = "Isi laporan (lihat tab di bawah):";
  ws.getCell(r, 2).font = { name: FONT, size: 11, bold: true };
  r++;
  for (const name of ["Laba Rugi", "Neraca", "Arus Kas", "Kinerja Penjualan"]) {
    ws.getCell(r, 2).value = "•  " + name;
    ws.getCell(r, 2).font = { name: FONT, size: 11 };
    r++;
  }
  return ws;
}

// ---------- public builders ----------

/** Combined 5-sheet monthly workbook. */
export async function buildMonthlyWorkbook(start: Date, end: Date, company: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "AAP Ledger";
  // Data for the summary cover (income + balance give the headline KPIs).
  const [income, balance] = await Promise.all([getIncomeStatement(start, end), getBalanceSheet(end)]);
  const receivable = balance.otherCurrentAssetRows.find((r) => r.code === "1100")?.balance ?? 0;
  const cashEnd = balance.cashBankTotal;
  addSummarySheet(wb, company, start, end, {
    revenue: income.revenue,
    grossProfit: income.grossProfit,
    netIncome: income.netIncome,
    receivable,
    cashEnd,
  });
  await addIncomeSheet(wb, company, start, end);
  await addBalanceSheet(wb, company, end);
  await addCashFlowSheet(wb, company, start, end);
  await addPerformanceSheet(wb, company, start, end);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

export type SingleReport = "income" | "balance" | "cashflow" | "performance";

/** Single-report workbook (one sheet). */
export async function buildSingleReport(
  type: SingleReport,
  company: string,
  start: Date,
  end: Date
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "AAP Ledger";
  if (type === "income") await addIncomeSheet(wb, company, start, end);
  else if (type === "balance") await addBalanceSheet(wb, company, end);
  else if (type === "cashflow") await addCashFlowSheet(wb, company, start, end);
  else await addPerformanceSheet(wb, company, start, end);
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

// ---------- Kartu Piutang (customer AR ledger) ----------

/**
 * A clean, formal Kartu Piutang workbook for one customer: company banner,
 * a running-balance ledger (Tanggal / Keterangan / Referensi / Debit / Kredit /
 * Saldo) with IDR formatting, zebra striping, and a bold closing balance.
 * Internal use. Returns null if the customer does not exist.
 */
export async function buildCustomerLedgerWorkbook(
  customerId: string,
  company: string
): Promise<{ buffer: Buffer; customerName: string } | null> {
  const { customer, entries, balance } = await getCustomerLedger(customerId);
  if (!customer) return null;

  const wb = new ExcelJS.Workbook();
  wb.creator = "AAP Ledger";
  const ws = wb.addWorksheet("Kartu Piutang", {
    views: [{ showGridLines: false, state: "frozen", ySplit: 5 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 } },
  });

  ws.columns = [
    { width: 13 }, // Tanggal
    { width: 42 }, // Keterangan
    { width: 20 }, // Referensi
    { width: 18 }, // Debit
    { width: 18 }, // Kredit
    { width: 20 }, // Saldo
  ];

  const asOf = `Per ${fmtDMY(new Date())}`;
  banner(ws, company, `Kartu Piutang — ${customer.name}`, asOf, 6);

  // Column headers (row 5).
  const headers = ["Tanggal", "Keterangan", "Referensi", "Debit", "Kredit", "Saldo"];
  const headerRow = ws.getRow(5);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: FONT, size: 10, bold: true, color: { argb: C.white } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.hdr } };
    cell.alignment = { horizontal: i >= 3 ? "right" : "left", vertical: "middle", indent: 1 };
    cell.border = { bottom: { style: "thin", color: { argb: C.black } } };
  });
  headerRow.height = 18;

  // Data rows.
  let r = 6;
  for (const e of entries) {
    const row = ws.getRow(r);
    const dateCell = row.getCell(1);
    dateCell.value = e.date ? fmtDMY(e.date) : "—";
    dateCell.font = { name: FONT, size: 10 };
    dateCell.alignment = { horizontal: "left", indent: 1 };

    const descCell = row.getCell(2);
    descCell.value = e.description;
    descCell.font = { name: FONT, size: 10 };
    descCell.alignment = { horizontal: "left", indent: 1, wrapText: true };

    const refCell = row.getCell(3);
    refCell.value = e.ref || "";
    refCell.font = { name: FONT, size: 10, color: { argb: C.mute } };
    refCell.alignment = { horizontal: "left", indent: 1 };

    const debitCell = row.getCell(4);
    if (e.debit) debitCell.value = e.debit;
    debitCell.numFmt = IDR;
    debitCell.font = { name: FONT, size: 10 };
    debitCell.alignment = { horizontal: "right", indent: 1 };

    const creditCell = row.getCell(5);
    if (e.credit) creditCell.value = e.credit;
    creditCell.numFmt = IDR;
    creditCell.font = { name: FONT, size: 10 };
    creditCell.alignment = { horizontal: "right", indent: 1 };

    const balCell = row.getCell(6);
    balCell.value = e.balance;
    balCell.numFmt = IDR;
    balCell.font = { name: FONT, size: 10, bold: true };
    balCell.alignment = { horizontal: "right", indent: 1 };

    // Zebra striping for readability.
    if ((r - 6) % 2 === 1) {
      for (let c = 1; c <= 6; c++) {
        ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
      }
    }
    r++;
  }

  if (entries.length === 0) {
    ws.mergeCells(r, 1, r, 6);
    const cell = ws.getCell(r, 1);
    cell.value = "Belum ada transaksi.";
    cell.font = { name: FONT, size: 10, italic: true, color: { argb: C.mute } };
    cell.alignment = { horizontal: "center" };
    r++;
  }

  // Closing balance.
  const totalRow = ws.getRow(r);
  ws.mergeCells(r, 1, r, 5);
  const label = totalRow.getCell(1);
  label.value = "Saldo Akhir";
  label.font = { name: FONT, size: 11, bold: true };
  label.alignment = { horizontal: "right", indent: 1 };
  const totalVal = totalRow.getCell(6);
  totalVal.value = balance;
  totalVal.numFmt = IDR;
  totalVal.font = { name: FONT, size: 11, bold: true };
  totalVal.alignment = { horizontal: "right", indent: 1 };
  for (let c = 1; c <= 6; c++) {
    ws.getCell(r, c).border = { top: { style: "thin", color: { argb: C.black } }, bottom: { style: "double", color: { argb: C.black } } };
  }

  const buf = await wb.xlsx.writeBuffer();
  return { buffer: Buffer.from(buf), customerName: customer.name };
}
