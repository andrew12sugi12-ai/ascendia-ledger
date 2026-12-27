import type { Locale } from "./dictionaries";

// The validation schemas (src/lib/validation) are shared by forms and server
// actions and know nothing about language, so their messages are written in
// English and looked up here for Indonesian readers.
const INDONESIAN: Record<string, string> = {
  "A component is listed more than once": "Ada komponen yang tercantum lebih dari sekali",
  "Account is required": "Pilih akun",
  "Add at least one item": "Tambahkan minimal satu barang",
  "Amount cannot be negative": "Jumlah tidak boleh negatif",
  "Amount must be greater than zero": "Jumlah harus lebih dari nol",
  "At least one line is required": "Isi minimal satu baris",
  "At least two lines are required": "Isi minimal dua baris",
  "Cash amount must be greater than zero": "Jumlah kas harus lebih dari nol",
  "Check the year": "Periksa kembali tahunnya",
  "Choose a cash/bank account": "Pilih akun kas/bank",
  "Choose a customer": "Pilih pelanggan",
  "Choose the account the asset was paid from": "Pilih akun yang dipakai membayar aset",
  "Choose at least one transaction": "Pilih minimal satu transaksi",
  "Choose the accumulated depreciation account": "Pilih akun akumulasi penyusutan",
  "Choose the asset account": "Pilih akun aset",
  "Choose the cash/bank account": "Pilih akun kas/bank",
  "Choose the depreciation expense account": "Pilih akun beban penyusutan",
  "Choose the disbursement account": "Pilih akun pencairan",
  "Choose the funding account": "Pilih akun sumber dana",
  "Choose the interest account": "Pilih akun beban bunga",
  "Choose the loan payable account": "Pilih akun utang pinjaman",
  "Choose the offset account": "Pilih akun lawan",
  "Choose where the cost is owed/paid": "Pilih akun utang atau kas untuk biaya ini",
  "Choose where the proceeds landed": "Pilih akun tempat uang hasil penjualan masuk",
  "Code is required": "Kode wajib diisi",
  "Code must be 20 characters or fewer": "Kode maksimal 20 karakter",
  "Commission must be zero or more": "Komisi tidak boleh negatif",
  "Component is required": "Pilih komponen",
  "Cost must be greater than zero": "Biaya harus lebih dari nol",
  "Credit limit must be zero or more": "Batas kredit tidak boleh negatif",
  "Customer is required": "Pilih pelanggan",
  "Description is required": "Keterangan wajib diisi",
  "Enter a valid email": "Alamat email tidak valid",
  "Enter a valid email address": "Alamat email tidak valid",
  "Enter an import cost or PPN Impor amount greater than zero":
    "Isi biaya impor atau PPN Impor lebih dari nol",
  "Enter either a debit or a credit, not both": "Isi salah satu: debit atau kredit",
  "Enter the email you sign in with.": "Isi email yang Anda pakai untuk masuk.",
  "Enter the rate as a fraction (0.12 = 12%)": "Bunga harus antara 0% dan 100%",
  "Enter whole days, from 0 to 365": "Isi jumlah hari, dari 0 sampai 365",
  "Enter why the bank refused it (the SKP reason)": "Isi alasan penolakan dari bank (SKP)",
  "Enter your password.": "Isi kata sandi Anda.",
  "Giro/cek number is required": "Nomor giro/cek wajib diisi",
  "Label is required": "Label wajib diisi",
  "Lender is required": "Isi nama pemberi pinjaman",
  "NPWP must be 15 or 16 digits": "NPWP harus 15 atau 16 angka",
  "Name is required": "Nama wajib diisi",
  "New carrying value cannot be negative": "Nilai buku baru tidak boleh negatif",
  "Notes must be 2000 characters or fewer": "Catatan maksimal 2000 karakter",
  "Opening balance must be zero or more": "Saldo awal tidak boleh negatif",
  "Password must be at least 10 characters": "Kata sandi minimal 10 karakter",
  "Payment account is required": "Pilih akun pembayaran",
  "Pick a bike to assemble": "Pilih sepeda yang akan dirakit",
  "Pick a date": "Pilih tanggal",
  "Prepayment must be greater than zero": "Pelunasan sebagian harus lebih dari nol",
  "Price must be zero or more": "Harga tidak boleh negatif",
  "Principal must be greater than zero": "Pokok pinjaman harus lebih dari nol",
  "Proceeds cannot be negative": "Hasil penjualan tidak boleh negatif",
  "Product is required": "Pilih produk",
  "Quantity must be greater than zero": "Jumlah harus lebih dari nol",
  "Quantity must be zero or more": "Jumlah tidak boleh negatif",
  "Quantity must be a whole number": "Jumlah harus bilangan bulat",
  "Rate cannot be negative": "Bunga tidak boleh negatif",
  "Reason is required": "Alasan wajib diisi",
  "Rework count must be a whole number": "Jumlah perbaikan harus bilangan bulat",
  "SKU is required": "SKU wajib diisi",
  "Salary cannot be negative": "Gaji tidak boleh negatif",
  "Salvage cannot be negative": "Nilai sisa tidak boleh negatif",
  "Salvage value cannot exceed the cost": "Nilai sisa tidak boleh melebihi harga perolehan",
  "Section name is required": "Nama bagian wajib diisi",
  "Select at least one product the import costs apply to":
    "Pilih minimal satu produk yang menanggung biaya impor",
  "Select who this payment is for": "Pilih pelanggan atau pemasok pembayaran ini",
  "Supplier is required": "Pilih pemasok",
  "Target must be zero or more": "Target tidak boleh negatif",
  "Term days must be zero or more": "Tempo tidak boleh negatif",
  "Term must be at least one month": "Tenor minimal satu bulan",
  "The first installment can't be due before the loan starts":
    "Angsuran pertama tidak boleh jatuh tempo sebelum pinjaman dimulai",
  "Total debits must equal total credits": "Total debit harus sama dengan total kredit",
  "Type RESET to confirm.": "Ketik RESET untuk konfirmasi.",
  "Unit cost must be zero or more": "Harga beli tidak boleh negatif",
  "Unit price must be zero or more": "Harga satuan tidak boleh negatif",
  "Use at most 3 decimals": "Maksimal 3 angka di belakang koma",
  "Useful life must be at least one month": "Umur manfaat minimal satu bulan",
  "With quarterly installments the term must be a multiple of 3 months":
    "Untuk angsuran per kuartal, tenor harus kelipatan 3 bulan",
  "Fill in how many the toko has to buy": "Isi berapa yang harus dibeli toko",
  "Fill in how many are free": "Isi berapa yang gratis",
  "The discount must be between 0% and 100%": "Diskon harus antara 0% dan 100%",
  "The last day can't be before the first day": "Hari terakhir tidak boleh sebelum hari pertama",
  "Choose at least one product": "Pilih minimal satu produk",
  "This product is already on the order": "Produk ini sudah ada di daftar",
};

// Zod's own wording ("Invalid input: expected …", "Too big: expected …") is
// for programmers.
const BUILT_IN = /^(Invalid|Too (small|big)|Unrecognized)/;

export function validationMessage(message: string | undefined, locale: Locale): string {
  if (!message || BUILT_IN.test(message)) {
    return locale === "id" ? "Periksa kembali isian ini." : "Check this field.";
  }
  return locale === "id" ? (INDONESIAN[message] ?? message) : message;
}

/** For the test that keeps this list complete. */
export const TRANSLATED_MESSAGES = Object.keys(INDONESIAN);
