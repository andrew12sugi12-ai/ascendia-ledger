/**
 * Puts a downloaded backup (menu Admin → Cadangan Data) into a NEW database: one
 * that holds nothing but what the installation puts there.
 *
 *   DATABASE_URL=...  npx prisma migrate deploy
 *   DATABASE_URL=...  ADMIN_PASSWORD=...  npm run db:restore -- Cadangan-Ascendia-2027-01-31.zip
 *
 * UPLOAD_DIR is where the uploaded proofs go (./uploads).
 *
 * A backup holds no passwords. Admins get ADMIN_PASSWORD and set up their
 * authenticator again; everyone else gets a new password from an admin (Users).
 * Secure notes only open with the NEXTAUTH_SECRET of the server they came from.
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { Prisma, PrismaClient } from "../src/generated/prisma";
import { BACKUP_FORMAT } from "../src/lib/backup-format";
import { hashPassword } from "../src/lib/password";

type Row = Record<string, unknown>;
type Table = {
  count(): Promise<number>;
  deleteMany(): Promise<{ count: number }>;
  createMany(args: { data: Row[] }): Promise<{ count: number }>;
};

/** What the installation itself fills: the chart of accounts and the first admin. */
const INSTALLED = ["AuditLog", "User", "Account"];

const models = Prisma.dmmf.datamodel.models;
type Model = (typeof models)[number];
const tableOf = (db: object, name: string) =>
  (db as Record<string, Table>)[name[0].toLowerCase() + name.slice(1)];

/** Records go in after the ones they point at. */
function inOrder() {
  const order: Model[] = [];
  const visit = (model: Model, path: string[]) => {
    if (order.includes(model)) return;
    if (path.includes(model.name)) throw new Error(`Tables point at each other: ${path.join(" → ")}`);
    for (const field of model.fields) {
      if (!field.relationFromFields?.length || field.type === model.name) continue;
      visit(models.find((m) => m.name === field.type)!, [...path, model.name]);
    }
    order.push(model);
  };
  for (const model of models) visit(model, []);
  return order;
}

async function main() {
  const [file] = process.argv.slice(2);
  const adminPassword = process.env.ADMIN_PASSWORD ?? "";
  if (!file) throw new Error("Which file? npm run db:restore -- backup.zip");
  if (adminPassword.length < 10) throw new Error("Set ADMIN_PASSWORD (10 characters or more).");

  const zip = await JSZip.loadAsync(readFileSync(file)).catch(() => new JSZip());
  const data = JSON.parse((await zip.file("data.json")?.async("string")) ?? "{}");
  if (data.format !== BACKUP_FORMAT) throw new Error("This is not a backup of this ERP.");

  const prisma = new PrismaClient();
  try {
    for (const { name } of models) {
      const found = await tableOf(prisma, name).count();
      if (name === "User" ? found > 1 : found > 0 && !INSTALLED.includes(name)) {
        throw new Error(`This database is already in use (${name}: ${found}). Nothing was changed.`);
      }
    }
    const adminHash = await hashPassword(adminPassword);
    const lockedHash = await hashPassword(randomBytes(24).toString("base64"));

    await prisma.$transaction(
      async (tx) => {
        for (const name of INSTALLED) await tableOf(tx, name).deleteMany();
        for (const { name, fields } of inOrder()) {
          const known = fields.filter((f) => f.kind !== "object");
          const rows = ((data.tables[name] ?? []) as Row[]).map((row) => {
            const out: Row = {};
            for (const { name: key, type } of known) {
              if (!(key in row)) continue;
              const value = row[key];
              out[key] = type === "DateTime" && value !== null ? new Date(String(value)) : value;
            }
            if (name === "User") {
              out.passwordHash = row.role === "ADMIN" ? adminHash : lockedHash;
              Object.assign(out, { twoFactorEnabled: false, failedLoginCount: 0, lockedUntil: null });
            }
            return out;
          });
          for (let i = 0; i < rows.length; i += 1000) {
            await tableOf(tx, name).createMany({ data: rows.slice(i, i + 1000) });
          }
          if (rows.length > 0) console.log(`${name}: ${rows.length}`);
        }
      },
      { timeout: 600_000 }
    );

    const { _sum } = await prisma.journalLine.aggregate({ _sum: { debit: true, credit: true } });
    console.log(`Total debit ${_sum.debit ?? 0}, total credit ${_sum.credit ?? 0}`);
  } finally {
    await prisma.$disconnect();
  }

  const root = path.resolve(process.env.UPLOAD_DIR || "uploads");
  let files = 0;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || !entry.name.startsWith("uploads/")) continue;
    const target = path.resolve(root, entry.name.slice("uploads/".length));
    if (!target.startsWith(root + path.sep) || existsSync(target)) continue;
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, await entry.async("nodebuffer"));
    files++;
  }
  console.log(`Uploaded files: ${files}. Done.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
