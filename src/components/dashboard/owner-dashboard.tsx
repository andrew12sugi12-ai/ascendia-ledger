import Link from "next/link";
import {
  Wallet,
  Banknote,
  TrendingUp,
  TrendingDown,
  ArrowDownLeft,
  ArrowUpRight,
  Boxes,
  Users,
  UserRound,
  BarChart3,
  PiggyBank,
} from "lucide-react";
import { formatIDR, formatIDRCompact } from "@/lib/currency";
import { prisma } from "@/lib/prisma";
import { getAccountBalance, listCashBankAccounts } from "@/server/services/accounts.service";
import { getInventoryValue } from "@/server/services/products.service";
import { getMonthlyRevenue } from "@/server/services/dashboard.service";
import { getIncomeStatement } from "@/server/services/reports.service";
import { getAnalytics } from "@/server/services/analytics.service";
import { RevenueBarChart } from "@/components/dashboard/revenue-bar-chart";
import { HBarChart, DonutChart } from "@/components/dashboard/mini-charts";
import { StatCard, DeltaChip } from "@/components/dashboard/cards";
import type { getDict } from "@/lib/i18n/server";

async function getAccountTotal(code: string) {
  const account = await prisma.account.findUnique({ where: { code } });
  if (!account) return 0;
  const { totalDebit, totalCredit } = await getAccountBalance(account.id);
  return account.normalBalance === "DEBIT" ? totalDebit - totalCredit : totalCredit - totalDebit;
}

function pctChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

// A labelled value row with a proportional bar — used in the financial-position
// card so the numbers read at a glance.
function PositionRow({ label, value, max, className }: { label: string; value: number; max: number; className: string }) {
  const pct = Math.max(1, (Math.abs(value) / Math.max(1, max)) * 100);
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium tabular-nums">{formatIDR(value)}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${className}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export async function OwnerDashboard({ dict }: { dict: Awaited<ReturnType<typeof getDict>> }) {
  const t = dict.dashboard;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

  const cashBankAccounts = await listCashBankAccounts();
  const cashBankBalances = await Promise.all(
    cashBankAccounts.map(async (account) => {
      const { totalDebit, totalCredit } = await getAccountBalance(account.id);
      return totalDebit - totalCredit;
    })
  );
  const totalCashBank = cashBankBalances.reduce((s, b) => s + b, 0);

  const [thisMonth, lastMonth, analytics, monthlyRevenue, ar, ap, inventoryValue] = await Promise.all([
    getIncomeStatement(monthStart, now),
    getIncomeStatement(lastMonthStart, lastMonthEnd),
    getAnalytics(monthStart, now),
    getMonthlyRevenue(12),
    getAccountTotal("1100"),
    getAccountTotal("2000"),
    getInventoryValue(),
  ]);

  const revDelta = pctChange(thisMonth.revenue, lastMonth.revenue);
  const netDelta = pctChange(thisMonth.netIncome, lastMonth.netIncome);
  const grossMarginPct = thisMonth.revenue > 0 ? (thisMonth.grossProfit / thisMonth.revenue) * 100 : 0;
  const netMarginPct = thisMonth.revenue > 0 ? (thisMonth.netIncome / thisMonth.revenue) * 100 : 0;

  const topCustomers = analytics.topCustomers.filter((c) => c.revenue > 0).slice(0, 6);
  const topReps = analytics.salesmanPerformance.filter((s) => s.revenue > 0).slice(0, 6);
  const positionMax = Math.max(totalCashBank, ar, ap, inventoryValue, 1);

  const netPositive = thisMonth.netIncome >= 0;
  const donutSlices = [
    { label: t.cogs, value: thisMonth.cogs, className: "stroke-violet-500" },
    { label: t.operatingExpenses, value: thisMonth.operatingExpenses, className: "stroke-amber-500" },
    {
      label: t.netProfit,
      value: Math.max(0, thisMonth.netIncome),
      className: "stroke-emerald-500",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.ownerTitle}</h1>
          <p className="text-sm text-muted-foreground">{t.ownerSubtitle}</p>
        </div>
        <Link
          href="/reports/analytics"
          className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <BarChart3 className="size-4" />
          {t.viewAnalytics}
        </Link>
      </div>

      {/* Headline KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={t.revenueMtd}
          value={formatIDRCompact(thisMonth.revenue)}
          icon={Banknote}
          tint="bg-blue-500/10 text-blue-600 dark:text-blue-400"
          sub={
            revDelta !== null ? (
              <span className="flex items-center gap-1">
                <DeltaChip pct={revDelta} /> {t.vsLastMonth}
              </span>
            ) : undefined
          }
        />
        <StatCard
          label={t.grossProfitMtd}
          value={formatIDRCompact(thisMonth.grossProfit)}
          icon={TrendingUp}
          tint="bg-violet-500/10 text-violet-600 dark:text-violet-400"
          sub={`${t.grossMargin} ${grossMarginPct.toFixed(0)}%`}
        />
        <StatCard
          label={t.netProfitMtd}
          value={formatIDRCompact(thisMonth.netIncome)}
          icon={netPositive ? PiggyBank : TrendingDown}
          tint={
            netPositive
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              : "bg-red-500/10 text-red-600 dark:text-red-400"
          }
          sub={
            netDelta !== null ? (
              <span className="flex items-center gap-1">
                <DeltaChip pct={netDelta} /> {t.vsLastMonth}
              </span>
            ) : undefined
          }
        />
        <StatCard
          label={t.cashBank}
          value={formatIDRCompact(totalCashBank)}
          icon={Wallet}
          tint="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        />
      </div>

      {/* Revenue trend */}
      <div className="rounded-xl border bg-card p-4">
        <div className="mb-2 flex items-center gap-2">
          <TrendingUp className="size-4 text-muted-foreground" />
          <h2 className="text-base font-medium">{t.revenueTrend}</h2>
        </div>
        <RevenueBarChart data={monthlyRevenue} />
      </div>

      {/* P&L composition + financial position */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border bg-card p-4">
          <h2 className="text-base font-medium">{t.plSnapshot}</h2>
          <DonutChart
            slices={donutSlices}
            centerValue={`${netMarginPct.toFixed(0)}%`}
            centerLabel={t.netProfit}
          />
          <div className="space-y-1.5 border-t pt-3 text-sm">
            <Row label={t.revenue} value={formatIDR(thisMonth.revenue)} />
            <Row label={t.cogs} value={`(${formatIDR(thisMonth.cogs)})`} muted />
            <Row label={t.grossProfit} value={formatIDR(thisMonth.grossProfit)} />
            <Row label={t.operatingExpenses} value={`(${formatIDR(thisMonth.operatingExpenses)})`} muted />
            <div className="flex items-center justify-between border-t pt-1.5 font-semibold">
              <span>{t.netProfit}</span>
              <span className={netPositive ? "" : "text-red-600 dark:text-red-400"}>
                {formatIDR(thisMonth.netIncome)}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-xl border bg-card p-4">
          <h2 className="text-base font-medium">{t.financialPosition}</h2>
          <div className="space-y-3">
            <PositionRow label={t.cashBank} value={totalCashBank} max={positionMax} className="bg-emerald-500" />
            <PositionRow label={t.receivables} value={ar} max={positionMax} className="bg-blue-500" />
            <PositionRow label={t.payables} value={ap} max={positionMax} className="bg-amber-500" />
            <PositionRow label={t.inventoryValue} value={inventoryValue} max={positionMax} className="bg-violet-500" />
          </div>
          <div className="grid grid-cols-2 gap-3 border-t pt-3">
            <MiniStat label={t.receivables} value={formatIDRCompact(ar)} icon={ArrowDownLeft} />
            <MiniStat label={t.payables} value={formatIDRCompact(ap)} icon={ArrowUpRight} />
            <MiniStat label={t.inventoryValue} value={formatIDRCompact(inventoryValue)} icon={Boxes} />
            <MiniStat label={t.deadStock} value={String(analytics.totals.deadStockCount)} icon={Boxes} />
          </div>
        </div>
      </div>

      {/* Top customers + sales team */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-muted-foreground" />
            <h2 className="text-base font-medium">{t.topCustomers}</h2>
          </div>
          {topCustomers.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t.noSalesMonth}</p>
          ) : (
            <HBarChart
              tint="fill-blue-500"
              rows={topCustomers.map((c) => ({
                label: c.name,
                value: c.revenue,
                meta: t.invoicesCount.replace("{n}", String(c.invoices)),
              }))}
            />
          )}
        </div>

        <div className="space-y-4 rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2">
            <UserRound className="size-4 text-muted-foreground" />
            <h2 className="text-base font-medium">{t.salesTeam}</h2>
          </div>
          {topReps.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t.noSalesMonth}</p>
          ) : (
            <HBarChart
              tint="fill-emerald-500"
              rows={topReps.map((s) => ({
                label: s.name,
                value: s.revenue,
                meta:
                  s.attainmentPct !== null
                    ? `${s.attainmentPct.toFixed(0)}%`
                    : t.invoicesCount.replace("{n}", String(s.invoices)),
              }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className={muted ? "tabular-nums text-muted-foreground" : "tabular-nums"}>{value}</span>
    </div>
  );
}

function MiniStat({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: string;
  icon: typeof Boxes;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-4" />
      </div>
      <div className="min-w-0">
        <p className="truncate text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-semibold tabular-nums">{value}</p>
      </div>
    </div>
  );
}
