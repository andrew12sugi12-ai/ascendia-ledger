import type { Prisma } from "@/generated/prisma";
import { PAGE_SIZE, betweenDays, type ListFilter } from "@/lib/list-params";
import { prisma } from "@/lib/prisma";

type DbClient = typeof prisma | Prisma.TransactionClient;

/** `action` needs a name in the dictionary (`auditActions`) to be readable. */
export async function logAudit(
  action: string,
  detail: unknown,
  userId: string,
  db: DbClient = prisma
) {
  await db.auditLog.create({
    data: {
      action,
      detail: typeof detail === "string" ? detail : JSON.stringify(detail),
      userId,
    },
  });
}

// These are moments, not business dates: a day starts at midnight in Jakarta.
const WIB = 7 * 60 * 60 * 1000;
const inJakarta = (day?: Date) => day && new Date(day.getTime() - WIB);

/** One page of the log. `status` is the action. */
export async function listAuditLogs(filter: ListFilter) {
  const { q, status, page } = filter;
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.AuditLogWhereInput = {
    action: status || undefined,
    createdAt: betweenDays({ from: inJakarta(filter.from), to: inJakarta(filter.to) }),
    OR: q ? [{ detail: text }, { user: { name: text } }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { user: { select: { name: true } } },
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { rows, total };
}
