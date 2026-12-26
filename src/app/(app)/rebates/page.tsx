import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { prisma } from "@/lib/prisma";
import { listRebates } from "@/server/services/rebate.service";
import { RebateManager, type RebateRow } from "@/components/rebates/rebate-manager";

export default async function RebatesPage() {
  // Rebates are an AR/credit operation — admin and bookkeeper only.
  const session = await auth();
  const role = session?.user?.role;
  if (role !== "ADMIN" && role !== "BOOKKEEPER") redirect("/dashboard");

  const dict = await getDict();
  const t = dict.rebates;

  const [rebatesRaw, customers] = await Promise.all([
    listRebates(),
    prisma.customer.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const rebates: RebateRow[] = rebatesRaw.map((r) => ({
    id: r.id,
    customerId: r.customerId,
    customerName: r.customer.name,
    year: r.year,
    quarter: r.quarter,
    basisAmount: Number(r.basisAmount),
    ratePct: r.ratePct != null ? Number(r.ratePct) : null,
    amount: Number(r.amount),
    status: r.status,
    note: r.note,
    appliedAt: r.appliedAt ? r.appliedAt.toISOString() : null,
  }));

  const now = new Date();
  const defaultQuarter = Math.floor(now.getMonth() / 3) + 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-muted-foreground mt-1 max-w-2xl">{t.subtitle}</p>
      </div>
      <RebateManager
        rebates={rebates}
        customers={customers}
        defaultYear={now.getFullYear()}
        defaultQuarter={defaultQuarter}
      />
    </div>
  );
}
