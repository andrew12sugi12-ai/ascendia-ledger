import type { Prisma } from "@/generated/prisma";
import type { prisma } from "@/lib/prisma";
import { missingAccount } from "@/server/errors";

type DbClient = typeof prisma | Prisma.TransactionClient;

/**
 * The accounts the app posts to by itself, found by their code. An admin may
 * rename them, but not remove or renumber them (see accounts.service).
 */
export const POSTING_ACCOUNTS = {
  receivable: { code: "1100", label: "Piutang Dagang" },
  giroInTransit: { code: "1150", label: "Giro Dalam Penagihan" },
  inventory: { code: "1200", label: "Persediaan" },
  ppnIn: { code: "1300", label: "PPN Masukan" },
  payable: { code: "2000", label: "Hutang Dagang" },
  ppnOut: { code: "2210", label: "PPN Keluaran" },
  bpjsPayable: { code: "2250", label: "Hutang BPJS" },
  pph21Payable: { code: "2260", label: "Hutang PPh 21" },
  otherDeductionPayable: { code: "2270", label: "Hutang Potongan Gaji Lainnya" },
  commissionPayable: { code: "2280", label: "Utang Komisi Perakitan" },
  equity: { code: "3000", label: "Modal Pemilik" },
  revaluationSurplus: { code: "3200", label: "Surplus Revaluasi" },
  sales: { code: "4000", label: "Penjualan" },
  salesDeductions: { code: "4900", label: "Retur & Potongan Penjualan" },
  disposalGain: { code: "4910", label: "Keuntungan Pelepasan Aset" },
  otherIncome: { code: "4920", label: "Pendapatan Lain-Lain" },
  cogs: { code: "5000", label: "Harga Pokok Penjualan" },
  salaries: { code: "6020", label: "Biaya Gaji Karyawan" },
  disposalLoss: { code: "6100", label: "Kerugian Pelepasan Aset" },
  impairmentLoss: { code: "6110", label: "Kerugian Penurunan Nilai Aset" },
  expenseOperational: { code: "6400", label: "Biaya Operasional" },
  expenseFixed: { code: "6600", label: "Biaya Tetap" },
  expenseSales: { code: "6800", label: "Biaya Sales" },
  stockAdjustment: { code: "6890", label: "Penyesuaian Persediaan" },
  exchangeDifference: { code: "6895", label: "Selisih Kurs" },
  expenseOther: { code: "6900", label: "Biaya Lain-Lain" },
} as const;

export type PostingAccount = keyof typeof POSTING_ACCOUNTS;

export const POSTING_CODES: string[] = Object.values(POSTING_ACCOUNTS).map((a) => a.code);

export const isPostingAccount = (code: string) => POSTING_CODES.includes(code);

/** Look the accounts up once; the result turns a name into an account id. */
export async function postingAccounts(db: DbClient) {
  const rows = await db.account.findMany({
    where: { code: { in: POSTING_CODES } },
    select: { id: true, code: true },
  });
  const idByCode = new Map(rows.map((r) => [r.code, r.id]));
  return (name: PostingAccount): string => {
    const { code, label } = POSTING_ACCOUNTS[name];
    const id = idByCode.get(code);
    if (!id) throw missingAccount(`${code} ${label}`);
    return id;
  };
}
