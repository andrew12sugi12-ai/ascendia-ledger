import { PrismaClient } from "@/generated/prisma";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

// Prisma gives a transaction 5 seconds by default. A long invoice, or one that
// waits its turn behind another save of the same product, may need more.
export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ transactionOptions: { maxWait: 10_000, timeout: 30_000 } });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
