import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma";
import { businessDay } from "@/lib/report-dates";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";

type DbClient = typeof prisma | Prisma.TransactionClient;

// Opening the books again is kept as a lock too, on a day before everything.
const OPEN = "1970-01-01";

/** The last day of the closed books (YYYY-MM-DD), or null when everything is open. */
export async function getLockedDay(db: DbClient = prisma): Promise<string | null> {
  const latest = await db.periodLock.findFirst({ orderBy: { createdAt: "desc" } });
  const day = latest?.lockedThrough.toISOString().slice(0, 10);
  return day && day !== OPEN ? day : null;
}

/** Is this date in the closed books? */
export async function isLocked(date: Date, db: DbClient = prisma) {
  const day = await getLockedDay(db);
  return !!day && businessDay(date) <= day;
}

// Throws when a non-admin tries to post into, or change something in, a locked
// period. Admins are exempt. An edit checks both the date it had and the date it
// gets: moving an entry out of a closed month changes that month too.
export async function assertPeriodOpen(
  dates: Date | (Date | null | undefined)[],
  userId: string,
  db: DbClient = prisma
) {
  const lockedDay = await getLockedDay(db);
  const list = (Array.isArray(dates) ? dates : [dates]).filter((d): d is Date => !!d);
  if (!lockedDay || list.every((d) => businessDay(d) > lockedDay)) return;

  const user = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role === "ADMIN") return;

  const until = new Date(lockedDay).toLocaleDateString("id-ID");
  throw new UserError(
    `The books are closed through ${until}. Ask an admin to make changes in that period.`,
    `Pembukuan sudah ditutup sampai ${until}. Minta admin untuk mengubah data di periode itu.`,
    "LOCKED"
  );
}

export async function setLockedDay(day: string | null, adminId: string) {
  await prisma.periodLock.create({
    data: { lockedThrough: new Date(`${day ?? OPEN}T23:59:59Z`), createdById: adminId },
  });
  await logAudit(day ? "LOCK_PERIOD" : "UNLOCK_PERIOD", { through: day }, adminId);
}
