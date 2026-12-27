import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { isPosted, RETURN_POSTED } from "@/server/sale-status";
import { balanceOf, loadCustomerAccounts, loadSupplierAccounts } from "@/server/services/balances.service";

type Value = string | number | Date | null | undefined;
type Column = { name: string; width: number; format?: "money" | "number" | "date" };

const FORMATS = { money: "#,##0;-#,##0;0", number: "#,##0.###", date: "dd/mm/yyyy" };

const text = (name: string, width = 18): Column => ({ name, width });
const money = (name: string): Column => ({ name, width: 17, format: "money" });
const number = (name: string): Column => ({ name, width: 11, format: "number" });
const date = (name: string): Column => ({ name, width: 12, format: "date" });

function addSheet(book: ExcelJS.Workbook, name: string, columns: Column[], rows: Value[][]) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map(({ name: header, width, format }) => ({
    header,
    width,
    style: format ? { numFmt: FORMATS[format] } : {},
  }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(row.map((v) => v ?? null));
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
}

const STATUS = {
  PENDING: "Menunggu persetujuan",
  APPROVED: "Disetujui",
  REJECTED: "Ditolak",
  DELIVERED: "Terkirim",
};

/** The records people look for, one kind per sheet, readable without the ERP. */
export async function buildDataWorkbook(): Promise<Buffer> {
  const [accounts, journal, customers, owed, suppliers, owing, products, sales, purchases, payments, returns] =
    await Promise.all([
      prisma.account.findMany({ orderBy: { code: "asc" } }),
      prisma.journalEntry.findMany({
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: { lines: { orderBy: { id: "asc" }, include: { account: true } } },
      }),
      prisma.customer.findMany({ orderBy: { name: "asc" }, include: { salesmanRel: true } }),
      loadCustomerAccounts(),
      prisma.supplier.findMany({ orderBy: { name: "asc" } }),
      loadSupplierAccounts(),
      prisma.product.findMany({ orderBy: { sku: "asc" } }),
      prisma.sale.findMany({
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: {
          customer: true,
          salesman: true,
          paymentAccount: true,
          lines: { orderBy: { id: "asc" }, include: { product: true } },
        },
      }),
      prisma.purchase.findMany({
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: {
          supplier: true,
          paymentAccount: true,
          lines: { orderBy: { id: "asc" }, include: { product: true } },
        },
      }),
      prisma.payment.findMany({
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: { customer: true, supplier: true, account: true },
      }),
      prisma.salesReturn.findMany({
        where: RETURN_POSTED,
        orderBy: { date: "asc" },
        include: { customer: true, sale: true },
      }),
    ]);

  const book = new ExcelJS.Workbook();
  const balances = new Map<string, number>();
  for (const { lines } of journal) {
    for (const l of lines) {
      const sign = l.account.normalBalance === "DEBIT" ? 1 : -1;
      const change = sign * (Number(l.debit) - Number(l.credit));
      balances.set(l.accountId, (balances.get(l.accountId) ?? 0) + change);
    }
  }
  const debt = new Map([
    ...owed.map((c) => [c.id, balanceOf(c)] as const),
    // Below zero when more was paid ahead than is owed.
    ...owing.map((s) => [s.id, balanceOf(s) - s.held] as const),
  ]);
  const invoice = (s: { id: string; reference: string | null }) =>
    s.reference || s.id.slice(0, 8).toUpperCase();

  addSheet(
    book,
    "Pelanggan",
    [text("Nama", 32), text("Kota"), text("Kontak"), text("Telepon"), text("Alamat", 40), text("NPWP", 20), text("Salesman"), number("Tempo (hari)"), money("Batas kredit"), money("Piutang")],
    customers.map((c) => [c.name, c.city, c.contactName, c.phone, c.address, c.npwp, c.salesmanRel?.name, c.termDays, Number(c.creditLimit), debt.get(c.id) ?? 0])
  );
  addSheet(
    book,
    "Pemasok",
    [text("Nama", 32), text("Kontak"), text("Telepon"), text("Alamat", 40), text("NPWP", 20), number("Waktu kirim (hari)"), money("Hutang")],
    suppliers.map((s) => [s.name, s.contactName, s.phone, s.address, s.npwp, s.leadDays, debt.get(s.id) ?? 0])
  );
  addSheet(
    book,
    "Produk",
    [text("SKU"), text("Nama", 44), text("Kategori", 13), money("Harga jual"), number("Stok"), number("Dipesan"), number("Stok minimum"), money("Harga pokok"), money("Nilai stok")],
    products.map((p) => [p.sku, p.name, p.category, Number(p.unitPrice), Number(p.quantityOnHand), Number(p.reservedQty), p.minStock === null ? null : Number(p.minStock), Number(p.unitCost), Number(p.quantityOnHand) * Number(p.unitCost)])
  );
  addSheet(
    book,
    "Penjualan",
    [date("Tanggal"), text("No. Faktur"), text("No. PO"), text("Pelanggan", 32), text("Salesman"), text("Status", 20), text("Dibayar lewat", 26), date("Jatuh tempo"), money("Potongan"), money("Netto"), money("PPN"), money("Total"), text("No. Faktur Pajak", 22)],
    sales.map((s) => [s.date, isPosted(s.status) ? invoice(s) : null, s.customerPo, s.customer.name, s.salesman?.name, STATUS[s.status], s.paymentAccount.name, s.dueDate, Number(s.discountAmount), Number(s.totalAmount), Number(s.ppnAmount), Number(s.totalAmount) + Number(s.ppnAmount), s.fakturNumber])
  );
  addSheet(
    book,
    "Barang Terjual",
    [date("Tanggal"), text("No. Faktur"), text("Pelanggan", 32), text("SKU"), text("Produk", 44), number("Jumlah"), money("Harga"), money("Total"), money("HPP")],
    sales
      .filter((s) => isPosted(s.status))
      .flatMap((s) =>
        s.lines.map((l) => [s.date, invoice(s), s.customer.name, l.product.sku, l.product.name, Number(l.quantity), Number(l.unitPrice), Number(l.lineTotal), Number(l.lineCOGS)])
      )
  );
  addSheet(
    book,
    "Retur Penjualan",
    [date("Tanggal"), text("No. Nota Kredit"), text("No. Faktur"), text("Pelanggan", 32), text("Alasan", 32), money("Netto"), money("PPN")],
    returns.map((r) => [r.date, r.number, invoice(r.sale), r.customer.name, r.reason, Number(r.totalAmount), Number(r.ppnAmount)])
  );
  addSheet(
    book,
    "Pembelian",
    [date("Tanggal"), text("Referensi"), text("Pemasok", 32), text("Dibayar lewat", 26), date("Jatuh tempo"), date("Diterima gudang"), money("Total")],
    purchases.map((p) => [p.date, p.reference, p.supplier.name, p.paymentAccount.name, p.dueDate, p.receivedAt, Number(p.totalAmount)])
  );
  addSheet(
    book,
    "Barang Dibeli",
    [date("Tanggal"), text("Referensi"), text("Pemasok", 32), text("SKU"), text("Produk", 44), number("Jumlah"), money("Harga"), money("Total")],
    purchases.flatMap((p) =>
      p.lines.map((l) => [p.date, p.reference, p.supplier.name, l.product.sku, l.product.name, Number(l.quantity), Number(l.unitCost), Number(l.lineTotal)])
    )
  );
  addSheet(
    book,
    "Pelunasan",
    [date("Tanggal"), text("Jenis", 22), text("Dari / kepada", 32), text("Cara", 12), text("Akun", 26), money("Jumlah"), money("Potongan"), text("Referensi"), text("No. giro/cek"), date("Tanggal giro"), text("Status giro", 12), text("Catatan", 32)],
    payments.map((p) => [p.date, p.type === "CUSTOMER_RECEIPT" ? "Terima dari pelanggan" : "Bayar pemasok", p.customer?.name ?? p.supplier?.name, p.method, p.account.name, Number(p.amount), Number(p.discount ?? 0), p.reference, p.instrumentNumber, p.dueDate, p.giroStatus, p.memo])
  );
  addSheet(
    book,
    "Akun",
    [text("Kode", 10), text("Nama", 44), text("Jenis", 12), money("Saldo")],
    accounts.map((a) => [a.code, a.name, a.type, Math.round((balances.get(a.id) ?? 0) * 100) / 100])
  );
  addSheet(
    book,
    "Jurnal",
    [date("Tanggal"), text("Catatan", 40), text("Referensi"), text("Kode", 10), text("Akun", 36), money("Debit"), money("Kredit"), text("Keterangan", 32)],
    journal.flatMap((e) =>
      e.lines.map((l) => [e.date, e.memo, e.reference, l.account.code, l.account.name, Number(l.debit), Number(l.credit), l.description])
    )
  );
  return Buffer.from(await book.xlsx.writeBuffer());
}
