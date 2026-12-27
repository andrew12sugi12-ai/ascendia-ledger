import { Banknote, HandCoins, Receipt, TrendingUp } from "lucide-react";
import type { Dict, Locale } from "@/lib/i18n/dictionaries";
import { age, fill } from "@/lib/i18n/fill";
import { formatIDRShort } from "@/lib/currency";
import { lateBuckets, monthToDate, pctChange } from "@/lib/dashboard-math";
import {
  getApprovalQueue,
  getCashAccounts,
  getLoanInstallmentsDue,
  getMonthlyPnl,
  getPayables,
  getPendingGiros,
  getProfit,
  getReceivables,
  getSalesDrivers,
  getStockMovement,
  overdueByCustomer,
  runningOut,
  stockValueByMovement,
} from "@/server/services/dashboard.service";
import { ArrivedPanel } from "@/components/dashboard/arrived-panel";
import { ColumnChart } from "@/components/dashboard/column-chart";
import {
  BarList,
  Bridge,
  DashboardHeader,
  Empty,
  Kpi,
  Panel,
  RowList,
  SplitBar,
  StatusList,
  Takeaway,
  type BridgeStep,
  type StatusItem,
} from "@/components/dashboard/parts";

const OUTLOOK_DAYS = 30;

const sum = (rows: { amount?: number; open?: number }[]) =>
  rows.reduce((s, r) => s + (r.amount ?? r.open ?? 0), 0);

export async function OwnerDashboard({ dict, locale }: { dict: Dict; locale: Locale }) {
  const t = dict.ownerDash;
  const rp = (n: number) => formatIDRShort(n, locale);
  const dateLocale = locale === "id" ? "id-ID" : "en-GB";

  const now = new Date();
  const mtd = monthToDate(now);

  const [profit, before, months, cash, receivables, payables, giros, loans, drivers, stock, queue] =
    await Promise.all([
      getProfit(mtd.start, mtd.end),
      getProfit(mtd.prevStart, mtd.prevEnd),
      getMonthlyPnl(12, now),
      getCashAccounts(),
      getReceivables(now),
      getPayables(now),
      getPendingGiros(now),
      getLoanInstallmentsDue(OUTLOOK_DAYS, now),
      getSalesDrivers(mtd.start, mtd.end),
      getStockMovement(now),
      getApprovalQueue(now),
    ]);

  const soon = <T extends { days: number }>(rows: T[]) => rows.filter((r) => r.days <= OUTLOOK_DAYS);

  // ── Cash outlook. Overdue invoices are left out of "coming in": they are
  // already late, so nobody can say when they arrive. Overdue bills are counted.
  const cashNow = cash.reduce((s, a) => s + a.balance, 0);
  const belowZero = cash.filter((a) => a.balance < 0).sort((a, b) => a.balance - b.balance);
  const invoicesIn = sum(soon(receivables.invoices).filter((i) => i.days >= 0));
  const giroIn = sum(soon(giros));
  const billsOut = sum(soon(payables.bills));
  const loansOut = sum(loans);
  const cashThen = cashNow + invoicesIn + giroIn - billsOut - loansOut;
  const cashSteps: BridgeStep[] = [
    { label: t.cashNow, value: cashNow, display: rp(cashNow), kind: "start" },
    ...[
      { label: t.cashInvoices, value: invoicesIn },
      { label: t.cashGiro, value: giroIn },
      { label: t.cashSuppliers, value: -billsOut },
      { label: t.cashLoans, value: -loansOut },
    ]
      .filter((s) => s.value !== 0)
      .map((s) => ({ ...s, display: (s.value > 0 ? "+" : "") + rp(s.value), kind: "step" as const })),
    { label: t.cashEnd, value: cashThen, display: rp(cashThen), kind: "end" },
  ];

  const walk: BridgeStep[] = [
    { label: t.walkSales, value: profit.sales, display: rp(profit.sales), kind: "start" },
    { label: t.walkGoods, value: -profit.goods, display: rp(-profit.goods), kind: "step" },
    { label: t.walkCosts, value: -profit.costs, display: rp(-profit.costs), kind: "step" },
    ...(profit.other !== 0
      ? [{ label: t.walkOther, value: profit.other, display: rp(profit.other), kind: "step" as const }]
      : []),
    { label: t.walkProfit, value: profit.net, display: rp(profit.net), kind: "end" },
  ];

  // ── Who owes us
  const late = lateBuckets(receivables.invoices);
  const debtors = overdueByCustomer(receivables.invoices);
  const overdue = late.late30 + late.lateOver30;

  // ── Who buys, who sells
  const topBuyers = drivers.customers.slice(0, 5);
  const restBuyers = drivers.customers.slice(5);
  const share = (n: number) => (drivers.total > 0 ? Math.round((n / drivers.total) * 100) : 0);
  const topShare = topBuyers[0] ? share(topBuyers[0].amount) : 0;
  const pace = (now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) * 100;

  const stockValue = stockValueByMovement(stock);
  const lowStock = runningOut(stock, 14, { minimum: true });

  // ── What needs a decision, most serious first
  const attention: StatusItem[] = [];
  if (belowZero.length > 0)
    attention.push({
      status: "bad",
      text: fill(t.negativeCash, { n: belowZero.length }),
      detail: fill(t.negativeCashWhy, {
        list: belowZero.map((a) => `${a.name} ${rp(a.balance)}`).join(", "),
      }),
      href: "/accounts",
    });
  // A forecast that starts below zero only repeats the problem above.
  if (cashNow >= 0 && cashThen < 0)
    attention.push({
      status: "bad",
      text: fill(t.shortfall, { amount: rp(-cashThen) }),
      detail: t.shortfallWhy,
    });
  if (debtors.length > 0)
    attention.push({
      status: late.lateOver30 > 0 ? "bad" : "warn",
      text: fill(t.overdue, { amount: rp(overdue), n: debtors.length }),
      detail:
        debtors[0].daysLate === null
          ? fill(t.overdueWhyOld, { name: debtors[0].name, amount: rp(debtors[0].amount) })
          : fill(t.overdueWhy, { name: debtors[0].name, amount: rp(debtors[0].amount), d: debtors[0].daysLate }),
      href: "/customers",
    });
  if (queue.orders.count > 0)
    attention.push({
      status: "warn",
      text: fill(t.ordersWaiting, { n: queue.orders.count, amount: rp(queue.orders.amount) }),
      detail: fill(t.ordersWaitingWhy, { age: age(queue.orders.oldestDays, dict) }),
      href: "/approvals",
    });
  if (queue.expenses.count > 0)
    attention.push({
      status: "warn",
      text: fill(t.expensesWaiting, { n: queue.expenses.count, amount: rp(queue.expenses.amount) }),
      detail: fill(t.expensesWaitingWhy, { age: age(queue.expenses.oldestDays, dict) }),
      href: "/approvals",
    });
  if (lowStock.length > 0)
    attention.push({
      status: "warn",
      text: fill(t.runningOut, { n: lowStock.length }),
      detail: lowStock.slice(0, 3).map((i) => i.name).join(", "),
      href: "/products",
    });

  // ── Headline comparisons
  const change = pctChange(profit.sales, before.sales);
  const salesNote =
    change === null
      ? t.salesNoBase
      : Math.abs(change) < 1
        ? t.salesFlat
        : fill(change > 0 ? t.salesUp : t.salesDown, { pct: Math.round(Math.abs(change)) });
  const kept = profit.sales > 0 ? Math.round((profit.net / profit.sales) * 100) : null;
  const range = `${mtd.start.getDate()}–${now.toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" })}`;

  return (
    <div className="space-y-6">
      <DashboardHeader title={t.title} subtitle={fill(t.subtitle, { range })} />

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title={t.attention} className="xl:col-span-2">
          {attention.length > 0 ? <StatusList items={attention} /> : <Empty done>{t.allGood}</Empty>}
        </Panel>
        <ArrivedPanel
          dict={dict}
          locale={locale}
          action={{ href: "/purchases", label: dict.arrivedPanel.all }}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          icon={Receipt}
          label={t.sales}
          value={rp(profit.sales)}
          note={salesNote}
          noteTone={change === null || Math.abs(change) < 1 ? undefined : change > 0 ? "good" : "bad"}
        />
        <Kpi
          icon={TrendingUp}
          label={t.profit}
          value={rp(profit.net)}
          note={
            profit.net < 0
              ? t.profitLoss
              : kept === null
                ? t.profitNone
                : fill(t.profitKeep, { n: kept })
          }
          noteTone={profit.net < 0 ? "bad" : undefined}
        />
        <Kpi
          icon={Banknote}
          label={t.cash}
          value={rp(cashNow)}
          note={
            belowZero.length > 0
              ? fill(t.cashBelow, { n: belowZero.length })
              : fill(t.cashNote, { n: cash.length })
          }
          noteTone={belowZero.length > 0 ? "bad" : undefined}
        />
        <Kpi
          icon={HandCoins}
          label={t.owed}
          value={rp(late.total)}
          note={overdue > 0 ? fill(t.owedLate, { amount: rp(overdue) }) : t.owedOk}
          noteTone={overdue > 0 ? "bad" : undefined}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel
          title={t.profitTitle}
          hint={t.profitHint}
          action={{ href: "/reports/income-statement", label: t.reportLink }}
          className="xl:col-span-2"
        >
          <ColumnChart
            unit="idr"
            caption={t.profitTitle}
            series={[
              { name: t.seriesSales, tone: "sales" },
              { name: t.seriesProfit, tone: "good" },
            ]}
            points={months.map((m) => ({
              label: m.month.toLocaleDateString(dateLocale, { month: "short" }),
              title: m.month.toLocaleDateString(dateLocale, { month: "long", year: "numeric" }),
              values: [m.sales, m.net],
            }))}
          />
        </Panel>
        <Panel title={t.walkTitle} hint={t.walkHint}>
          <Bridge steps={walk} />
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t.cashTitle} hint={t.cashHint}>
          <Takeaway>
            {cashNow < 0
              ? t.cashUnsure
              : cashThen >= 0
                ? fill(t.cashYes, { amount: rp(cashThen) })
                : fill(t.cashNo, { amount: rp(-cashThen) })}
          </Takeaway>
          <Bridge steps={cashSteps} />
          {overdue > 0 && (
            <p className="text-xs text-muted-foreground">{fill(t.cashOverdueNote, { amount: rp(overdue) })}</p>
          )}
        </Panel>

        <Panel title={t.owedTitle} hint={t.owedHint} action={{ href: "/customers", label: t.customersLink }}>
          {late.total > 0 && (
            <SplitBar
              parts={[
                { label: t.notDue, value: late.notDue, display: rp(late.notDue), tone: "good" },
                { label: t.late30, value: late.late30, display: rp(late.late30), tone: "warn" },
                { label: t.lateOver30, value: late.lateOver30, display: rp(late.lateOver30), tone: "bad" },
              ]}
            />
          )}
          {debtors.length > 0 ? (
            <div className="border-t pt-2">
              <RowList
                rows={debtors.slice(0, 4).map((d) => ({
                  key: d.id,
                  title: d.name,
                  value: rp(d.amount),
                  valueSub:
                    d.daysLate === null
                      ? dict.common.openingBalance
                      : fill(t.daysLate, { n: d.daysLate }),
                  valueTone: "bad",
                  href: `/customers/${d.id}`,
                }))}
              />
            </div>
          ) : (
            <Empty done>{t.nobodyLate}</Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title={t.buyersTitle} hint={t.buyersHint}>
          {topBuyers.length === 0 ? (
            <Empty>{t.noSales}</Empty>
          ) : (
            <>
              <Takeaway>
                {topShare >= 30
                  ? fill(t.buyersOne, { name: topBuyers[0].name, pct: topShare })
                  : fill(t.buyersSpread, { pct: topShare })}
              </Takeaway>
              <BarList
                max={drivers.total}
                bars={[
                  ...topBuyers.map((c) => ({
                    key: c.id,
                    label: c.name,
                    value: c.amount,
                    display: `${share(c.amount)}% · ${rp(c.amount)}`,
                    href: `/customers/${c.id}`,
                  })),
                  ...(restBuyers.length > 0
                    ? [
                        {
                          key: "rest",
                          label: fill(t.others, { n: restBuyers.length }),
                          value: sum(restBuyers),
                          display: `${share(sum(restBuyers))}% · ${rp(sum(restBuyers))}`,
                          tone: "mute" as const,
                        },
                      ]
                    : []),
                ]}
              />
            </>
          )}
        </Panel>

        <Panel title={t.teamTitle} hint={t.teamHint} action={{ href: "/salesmen", label: t.teamLink }}>
          {drivers.reps.length === 0 ? (
            <Empty>{t.teamNone}</Empty>
          ) : (
            <BarList
              max={100}
              bars={drivers.reps.slice(0, 6).map((r) => ({
                key: r.id,
                label: r.name,
                value: r.target > 0 ? (r.amount / r.target) * 100 : 0,
                display: rp(r.amount),
                sub:
                  r.target > 0
                    ? fill(t.teamPct, { pct: Math.round((r.amount / r.target) * 100), amount: rp(r.target) })
                    : t.teamNoTarget,
                marker: r.target > 0 ? pace : undefined,
              }))}
            />
          )}
        </Panel>

        <Panel title={t.stockTitle} hint={t.stockHint} action={{ href: "/reports/analytics", label: t.stockLink }}>
          {stockValue.total <= 0 ? (
            <Empty>{t.noStock}</Empty>
          ) : (
            <>
              <SplitBar
                parts={[
                  { label: t.stockMoving, value: stockValue.moving, display: rp(stockValue.moving), tone: "good" },
                  { label: t.stockSlow, value: stockValue.slow, display: rp(stockValue.slow), tone: "warn" },
                  { label: t.stockIdle, value: stockValue.idle, display: rp(stockValue.idle), tone: "bad" },
                  { label: t.stockFresh, value: stockValue.fresh, display: rp(stockValue.fresh), tone: "mute" },
                ]}
              />
              {stockValue.idleItems.length > 0 ? (
                <div className="border-t pt-3">
                  <p className="text-sm font-medium">{t.stockIdleList}</p>
                  <RowList
                    rows={stockValue.idleItems.slice(0, 3).map((i) => ({
                      key: i.id,
                      title: i.name,
                      sub: fill(t.onHand, { n: i.onHand.toLocaleString("id-ID") }),
                      value: rp(i.value),
                    }))}
                  />
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">{t.stockIdleNone}</p>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
