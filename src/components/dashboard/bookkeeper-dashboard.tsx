import type { Dict, Locale } from "@/lib/i18n/dictionaries";
import { age, fill } from "@/lib/i18n/fill";
import { formatIDR, formatIDRShort } from "@/lib/currency";
import { addDays } from "@/lib/dashboard-math";
import {
  getApprovalQueue,
  getCashAccounts,
  getLedgerChecks,
  getLoanInstallmentsDue,
  getPayables,
  getPendingGiros,
  getReceivables,
} from "@/server/services/dashboard.service";
import { getDueDepreciation } from "@/server/services/fixed-assets.service";
import { listLatestEntries } from "@/server/services/journal.service";
import { getLockedDay } from "@/server/services/period.service";
import { listExpectedOrders } from "@/server/services/purchase-orders.service";
import { countWithoutInvoice } from "@/server/services/purchases.service";
import { listOpenExpenses } from "@/server/services/recurring-expenses.service";
import { ArrivedPanel } from "@/components/dashboard/arrived-panel";
import { ColumnChart } from "@/components/dashboard/column-chart";
import {
  DashboardHeader,
  Empty,
  Panel,
  RowList,
  StatusList,
  Takeaway,
  type Row,
  type StatusItem,
} from "@/components/dashboard/parts";

const WEEKS = 4;

export async function BookkeeperDashboard({ dict, locale }: { dict: Dict; locale: Locale }) {
  const t = dict.acctDash;
  const rp = (n: number) => formatIDRShort(n, locale);
  const dateLocale = locale === "id" ? "id-ID" : "en-GB";
  const now = new Date();

  const [queue, giros, depreciation, receivables, payables, loans, cash, checks, lockedDay, entries, expected, repeating, noInvoice] =
    await Promise.all([
      getApprovalQueue(now),
      getPendingGiros(now),
      getDueDepreciation(500),
      getReceivables(now),
      getPayables(now),
      getLoanInstallmentsDue(30, now),
      getCashAccounts(),
      getLedgerChecks(),
      getLockedDay(),
      listLatestEntries(6),
      listExpectedOrders(),
      listOpenExpenses(),
      countWithoutInvoice(),
    ]);

  // ── To process: only what is actually waiting
  const dueGiros = giros.filter((g) => g.days <= 0);
  const dueExpenses = repeating.filter((e) => e.isDue);
  const lateOrders = expected.filter((o) => o.late);
  const depreciationTotal = depreciation.reduce((s, d) => s + d.amount, 0);
  const todo: Row[] = [
    {
      key: "orders",
      n: queue.orders.count,
      title: t.orders,
      sub: fill(t.ordersWhy, {
        amount: rp(queue.orders.amount),
        age: age(queue.orders.oldestDays, dict),
      }),
      value: fill(t.nOrders, { n: queue.orders.count }),
      href: "/approvals",
    },
    {
      key: "expenses",
      n: queue.expenses.count,
      title: t.expenses,
      sub: fill(t.expensesWhy, {
        amount: rp(queue.expenses.amount),
        age: age(queue.expenses.oldestDays, dict),
      }),
      value: fill(t.nRequests, { n: queue.expenses.count }),
      href: "/approvals",
    },
    {
      key: "giros",
      n: dueGiros.length,
      title: t.giros,
      sub: fill(t.girosWhy, { amount: rp(dueGiros.reduce((s, g) => s + g.amount, 0)) }),
      value: fill(t.nGiros, { n: dueGiros.length }),
      href: "/payments",
    },
    {
      key: "depreciation",
      n: depreciation.length,
      title: t.depreciation,
      sub: fill(t.depreciationWhy, { amount: rp(depreciationTotal) }),
      value: fill(t.nEntries, { n: depreciation.length }),
      href: "/assets",
    },
    {
      key: "recurring",
      n: dueExpenses.length,
      title: t.recurring,
      sub: fill(t.recurringWhy, { amount: rp(dueExpenses.reduce((s, e) => s + e.amount, 0)) }),
      value: fill(t.nExpenses, { n: dueExpenses.length }),
      href: "/expenses",
    },
    {
      key: "noInvoice",
      n: noInvoice,
      title: t.noInvoice,
      sub: t.noInvoiceWhy,
      value: fill(t.nPurchases, { n: noInvoice }),
      href: "/purchases",
    },
    {
      key: "discrepancies",
      n: checks.discrepancies,
      title: t.discrepancies,
      sub: t.discrepanciesWhy,
      value: fill(t.nPurchases, { n: checks.discrepancies }),
      href: "/purchases",
    },
    {
      key: "returnsDiffer",
      n: checks.returnsDiffer,
      title: t.returnsDiffer,
      sub: t.returnsDifferWhy,
      value: fill(t.nReturns, { n: checks.returnsDiffer }),
      href: "/returns",
    },
    {
      key: "lateOrders",
      n: lateOrders.length,
      title: t.lateOrders,
      sub: t.lateOrdersWhy,
      value: fill(t.nSupplierOrders, { n: lateOrders.length }),
      href: "/purchases",
    },
  ].filter((r) => r.n > 0);

  // ── Are the books in order?
  const compare = (cards: number, ledger: number) => Math.abs(cards - ledger) >= 1;
  const arOff = compare(receivables.subledgerTotal, checks.ar);
  const apOff = compare(payables.subledgerTotal, checks.ap);
  const belowZero = cash.filter((a) => a.balance < 0);
  // Unlocking writes 1970-01-01, which means "nothing is locked".
  const health: StatusItem[] = [
    Math.abs(checks.imbalance) < 1
      ? { status: "ok", text: t.balancedOk }
      : {
          status: "bad",
          text: fill(t.balancedBad, { amount: formatIDR(Math.abs(checks.imbalance)) }),
          href: "/reports/trial-balance",
        },
    arOff
      ? {
          status: "warn",
          text: fill(t.arBad, { amount: formatIDR(Math.abs(receivables.subledgerTotal - checks.ar)) }),
          detail: fill(t.arWhy, { a: formatIDR(receivables.subledgerTotal), b: formatIDR(checks.ar) }),
          href: "/journal-entries",
        }
      : { status: "ok", text: t.arOk },
    apOff
      ? {
          status: "warn",
          text: fill(t.apBad, { amount: formatIDR(Math.abs(payables.subledgerTotal - checks.ap)) }),
          detail: fill(t.apWhy, { a: formatIDR(payables.subledgerTotal), b: formatIDR(checks.ap) }),
          href: "/journal-entries",
        }
      : { status: "ok", text: t.apOk },
    belowZero.length > 0
      ? {
          status: "bad",
          text: fill(t.cashBad, { n: belowZero.length }),
          detail: belowZero.map((a) => a.name).join(", "),
          href: "/accounts",
        }
      : { status: "ok", text: t.cashOk },
    checks.negativeStock > 0
      ? { status: "warn", text: fill(t.stockBad, { n: checks.negativeStock }), href: "/products" }
      : { status: "ok", text: t.stockOk },
    {
      status: "info",
      text: lockedDay
        ? fill(t.lockedThrough, {
            date: new Date(lockedDay).toLocaleDateString(dateLocale, { day: "numeric", month: "long", year: "numeric" }),
          })
        : t.notLocked,
    },
  ];

  // ── Money in and out by due date: overdue, then the next four weeks
  const moneyIn = [
    ...receivables.invoices.map((i) => ({ days: i.days, amount: i.open })),
    ...giros.map((g) => ({ days: g.days, amount: g.amount })),
  ];
  const bills = [
    ...payables.bills.map((b) => ({ ...b, kind: t.supplier })),
    ...loans.map((l) => ({ ...l, kind: t.loan })),
  ].sort((a, b) => a.days - b.days);
  const moneyOut = bills.map((b) => ({ days: b.days, amount: b.open }));
  const between = (rows: { days: number; amount: number }[], from: number, to: number) =>
    rows.filter((r) => r.days >= from && r.days <= to).reduce((s, r) => s + r.amount, 0);
  const shortDate = (d: Date) => d.toLocaleDateString(dateLocale, { day: "numeric", month: "short" });
  const flow = [
    { label: t.flowLate, title: t.flowLate, values: [between(moneyIn, -Infinity, -1), between(moneyOut, -Infinity, -1)] },
    ...Array.from({ length: WEEKS }, (_, i) => {
      const from = addDays(now, i * 7);
      const to = addDays(now, i * 7 + 6);
      const label = fill(t.flowNext, {
        from: from.getMonth() === to.getMonth() ? from.getDate() : shortDate(from),
        to: shortDate(to),
      });
      return {
        label,
        title: label,
        values: [between(moneyIn, i * 7, i * 7 + 6), between(moneyOut, i * 7, i * 7 + 6)],
      };
    }),
  ];

  const dueText = (days: number) =>
    days < 0 ? fill(t.late, { n: -days }) : days === 0 ? t.dueToday : fill(t.dueIn, { n: days });
  const dueTone = (days: number): Row["valueTone"] => (days < 0 ? "bad" : days <= 7 ? "warn" : undefined);
  const payable = bills.filter((b) => b.days <= 30);
  const balances = cash.filter((a) => a.balance !== 0);

  return (
    <div className="space-y-6">
      <DashboardHeader title={t.title} subtitle={t.subtitle} />

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title={t.todoTitle} hint={t.todoHint}>
          {todo.length > 0 ? <RowList rows={todo} /> : <Empty done>{t.todoDone}</Empty>}
        </Panel>
        <Panel title={t.checksTitle} hint={t.checksHint}>
          <StatusList items={health} />
        </Panel>
        <ArrivedPanel
          dict={dict}
          locale={locale}
          action={{ href: "/purchases", label: dict.arrivedPanel.all }}
          className="lg:col-span-2 xl:col-span-1"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title={t.flowTitle} hint={t.flowHint} className="xl:col-span-2">
          <Takeaway>
            {fill(t.flowMore, {
              in: rp(between(moneyIn, 0, WEEKS * 7 - 1)),
              out: rp(between(moneyOut, 0, WEEKS * 7 - 1)),
            })}
          </Takeaway>
          <ColumnChart
            unit="idr"
            caption={t.flowTitle}
            series={[
              { name: t.flowIn, tone: "good" },
              { name: t.flowOut, tone: "sales" },
            ]}
            points={flow}
          />
        </Panel>
        <Panel title={t.cashTitle} hint={t.cashHint} action={{ href: "/accounts", label: t.seeAll }}>
          {balances.length > 0 ? (
            <RowList
              rows={[
                ...balances.map((a) => ({
                  key: a.id,
                  title: a.name,
                  sub: a.code,
                  value: formatIDR(a.balance),
                  valueSub: a.balance < 0 ? t.belowZero : undefined,
                  valueTone: "bad" as const,
                })),
                {
                  key: "total",
                  title: dict.common.total,
                  value: formatIDR(balances.reduce((s, a) => s + a.balance, 0)),
                },
              ]}
            />
          ) : (
            <Empty>{t.cashNone}</Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t.collectTitle} hint={t.collectHint} action={{ href: "/customers", label: t.seeAll }}>
          {receivables.invoices.length > 0 ? (
            <RowList
              rows={receivables.invoices.slice(0, 7).map((i) => ({
                key: i.saleId ?? `opening-${i.customerId}`,
                title: i.customer,
                sub: i.ref ?? t.openingBalance,
                value: formatIDR(i.open),
                valueSub: i.due ? dueText(i.days) : undefined,
                valueTone: dueTone(i.days),
                href: i.saleId ? `/sales/${i.saleId}` : `/customers/${i.customerId}`,
              }))}
            />
          ) : (
            <Empty done>{t.collectNone}</Empty>
          )}
        </Panel>
        <Panel title={t.payTitle} hint={t.payHint} action={{ href: "/purchases", label: t.seeAll }}>
          {payable.length > 0 ? (
            <RowList
              rows={payable.slice(0, 7).map((b) => ({
                key: b.id,
                title: b.name,
                sub: b.kind,
                value: formatIDR(b.open),
                valueSub: dueText(b.days),
                valueTone: dueTone(b.days),
                href: b.href,
              }))}
            />
          ) : (
            <Empty done>{t.payNone}</Empty>
          )}
        </Panel>
      </div>

      <Panel title={t.entriesTitle} hint={t.entriesHint} action={{ href: "/journal-entries", label: t.seeAll }}>
        {entries.length > 0 ? (
          <RowList
            rows={entries.map((e) => ({
              key: e.id,
              title: e.memo || dict.journal.sourceLabels[e.sourceType] || e.sourceType,
              sub: [
                e.date.toLocaleDateString(dateLocale, { day: "numeric", month: "short", year: "numeric" }),
                dict.journal.sourceLabels[e.sourceType] ?? e.sourceType,
                fill(t.postedBy, { name: e.createdBy.name }),
              ].join(" · "),
              value: formatIDR(e.lines.reduce((s, l) => s + Number(l.debit), 0)),
              href: `/journal-entries/${e.id}`,
            }))}
          />
        ) : (
          <Empty>{t.entriesNone}</Empty>
        )}
      </Panel>
    </div>
  );
}
