import fs from "fs/promises";
import path from "path";
import { Readable } from "stream";
import JSZip from "jszip";
import { Prisma } from "@/generated/prisma";
import { BACKUP_FORMAT, BACKUP_SECRETS } from "@/lib/backup-format";
import { prisma } from "@/lib/prisma";
import { businessDay, reportToday } from "@/lib/report-dates";
import { UPLOAD_ROOT } from "@/lib/uploads";
import { logAudit } from "@/server/services/audit.service";
import { buildDataWorkbook } from "@/server/services/backup-excel";

const README = (day: string) => `CADANGAN DATA - PT ASCENDIA AGNI PERKASA
Dibuat: ${day}

Data.xlsx    Catatan utama, bisa langsung dibuka di Excel.
data.json    Seluruh isi database, untuk memulihkan ERP.
uploads/     Foto dan PDF bukti yang pernah diunggah.

Yang TIDAK ada di sini: kata sandi dan kode authenticator pengguna. Isi Catatan
Rahasia ada, tetapi terkunci: hanya bisa dibuka dengan NEXTAUTH_SECRET dari server.

Simpan file ini di tempat yang aman. Isinya semua angka dan data pelanggan.

Memulihkan (oleh teknisi), ke database baru yang belum dipakai:
  npx prisma migrate deploy
  ADMIN_PASSWORD=... npm run db:restore -- cadangan.zip
Penjelasan lengkapnya ada di scripts/restore.ts di kode ERP.
`;

/** Every table, all as it was at the same moment. */
async function readEverything() {
  return prisma.$transaction(
    async (tx) => {
      const tables: Record<string, Record<string, unknown>[]> = {};
      for (const { name } of Prisma.dmmf.datamodel.models) {
        const model = (name[0].toLowerCase() + name.slice(1)) as Uncapitalize<Prisma.ModelName>;
        const table = tx[model] as unknown as {
          findMany(): Promise<Record<string, unknown>[]>;
        };
        const secrets = BACKUP_SECRETS[name] ?? [];
        tables[name] = (await table.findMany()).map((row) =>
          Object.fromEntries(Object.entries(row).filter(([key]) => !secrets.includes(key)))
        );
      }
      return tables;
    },
    { isolationLevel: "RepeatableRead", timeout: 120_000, maxWait: 10_000 }
  );
}

/** Proofs on the server's disk, read one at a time while the ZIP is being sent. */
async function addUploads(zip: JSZip) {
  const names = await fs.readdir(UPLOAD_ROOT, { recursive: true }).catch(() => []);
  for (const name of names) {
    const full = path.join(UPLOAD_ROOT, name);
    if (!(await fs.stat(full).catch(() => null))?.isFile()) continue;
    const content = Readable.from(
      (async function* () {
        yield await fs.readFile(full);
      })()
    );
    // Photos and PDFs are compressed already.
    zip.file(`uploads/${name.split(path.sep).join("/")}`, content, { compression: "STORE" });
  }
}

/** One ZIP with everything the ERP knows. */
export async function buildBackup(userId: string) {
  const createdAt = new Date();
  const tables = await readEverything();
  const zip = new JSZip();
  zip.file("BACA-SAYA.txt", README(businessDay(createdAt)));
  zip.file("Data.xlsx", await buildDataWorkbook());
  zip.file(
    "data.json",
    JSON.stringify({ format: BACKUP_FORMAT, createdAt, tables }, null, 1),
    { compression: "DEFLATE" }
  );
  await addUploads(zip);
  await logAudit(
    "DOWNLOAD_BACKUP",
    { records: Object.values(tables).reduce((n, rows) => n + rows.length, 0) },
    userId
  );
  return {
    fileName: `Cadangan-Ascendia-${reportToday()}.zip`,
    stream: zip.generateNodeStream({ streamFiles: true }),
  };
}

/** When a backup was last downloaded, and by whom. */
export async function lastBackup() {
  const log = await prisma.auditLog.findFirst({
    where: { action: "DOWNLOAD_BACKUP" },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true, user: { select: { name: true } } },
  });
  return log && { at: log.createdAt, by: log.user.name };
}
