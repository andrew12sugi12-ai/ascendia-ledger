import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Plus } from "lucide-react";
import { auth } from "@/auth";
import { cn } from "@/lib/utils";
import { getDict, getLocale } from "@/lib/i18n/server";
import { fill } from "@/lib/i18n/fill";
import { formatIDRShort } from "@/lib/currency";
import { pctChange, targetPace } from "@/lib/dashboard-math";
import { getSalesmanDashboard } from "@/server/services/dashboard-sales.service";
import { ArrivedPanel } from "@/components/dashboard/arrived-panel";
import { ColumnChart } from "@/components/dashboard/column-chart";
import {
  BarList,
  DashboardHeader,
  Empty,
  Meter,
  Panel,
  RowList,
  Takeaway,
  type Row,
} from "@/components/dashboard/parts";
import { buttonVariants } from "@/components/ui/button";

export default async function SalesmanDashboardPage() {
  const [session, dict, locale] = await Promise.all([auth(), getDict(), getLocale()]);
  const user = session?.user;
  if (!user) redirect("/login");

  const t = dict.salesDash;
  const rp = (n: number) => formatIDRShort(n, locale);
  const dateLocale = locale === "id" ? "id-ID" : "en-GB";
  const now = new Date();
  const d = await getSalesmanDashboard(user.id, now);

  const hasTarget = d.target > 0;
  const pace = targetPace(d.salesThisMonth, d.target, now);
  const change = pctChange(d.salesThisMonth, d.salesSameDaysLastMonth);
  const changeText =
    change === null
      ? t.noBase
      : fill(change >= 0 ? t.more : t.less, { pct: Math.round(Math.abs(change)) });

  const statusText: Record<string, { label: string; tone?: Row["valueTone"] }> = {
    PENDING: { label: t.statusPending, tone: "warn" },
    APPROVED: { label: t.statusApproved },
    DELIVERED: { label: t.statusDelivered, tone: "good" },
    REJECTED: { label: t.statusRejected, tone: "bad" },
  };
  const stages = [
    { label: t.stagePending, ...d.pipeline.pending },
    { label: t.stageApproved, ...d.pipeline.approved },
    { label: t.stageDelivered, ...d.pipeline.delivered },
  ];

  return (
    <div className="space-y-6">
      <DashboardHeader
        title={fill(t.title, { name: user.name ?? "" })}
        subtitle={fill(t.subtitle, { month: now.toLocaleDateString(dateLocale, { month: "long", year: "numeric" }) })}
      >
        <Link href="/salesman/orders" className={cn(buttonVariants({ size: "lg" }), "gap-2")}>
          <Plus className="size-4" />
          {t.newOrder}
        </Link>
      </DashboardHeader>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel
          title={hasTarget ? t.targetTitle : t.noTargetTitle}
          hint={hasTarget ? t.targetHint : t.noTargetHint}
        >
          <div>
            <p className="text-3xl font-semibold tracking-tight">{rp(d.salesThisMonth)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasTarget
                ? fill(t.ofTarget, { pct: Math.round(pace.donePct), amount: rp(d.target) })
                : t.noTarget}
            </p>
          </div>
          {hasTarget && (
            <>
              <Meter
                thick
                pct={pace.donePct}
                tone={pace.onPace ? "good" : "warn"}
                marker={pace.remaining > 0 ? pace.pacePct : undefined}
              />
              <Takeaway>
                {pace.remaining === 0
                  ? t.reached
                  : fill(pace.onPace ? t.onPace : t.behind, {
                      amount: rp(pace.remaining),
                      perDay: rp(pace.perDay),
                      d: pace.daysLeft,
                    })}
              </Takeaway>
            </>
          )}
          <p className="text-sm text-muted-foreground">{changeText}</p>
        </Panel>

        <Panel title={t.trendTitle} hint={t.trendHint}>
          {d.monthly.some((m) => m.amount > 0) ? (
            <ColumnChart
              unit="idr"
              caption={t.trendTitle}
              series={[{ name: t.seriesSales, tone: "sales" }]}
              target={hasTarget ? { value: d.target, label: fill(t.target, { amount: rp(d.target) }) } : undefined}
              points={d.monthly.map((m) => ({
                label: m.month.toLocaleDateString(dateLocale, { month: "short" }),
                title: m.month.toLocaleDateString(dateLocale, { month: "long", year: "numeric" }),
                values: [m.amount],
              }))}
            />
          ) : (
            <Empty>{t.trendNone}</Empty>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Panel title={t.ordersTitle} hint={t.ordersHint} action={{ href: "/salesman/orders", label: t.allOrders }} className="xl:col-span-2">
          <ol className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
            {stages.map((s, i) => (
              <li key={s.label} className="flex min-w-0 flex-1 flex-col items-center gap-2 sm:flex-row">
                <div className="w-full min-w-0 flex-1 rounded-lg bg-muted/60 p-3">
                  <p className="text-sm text-muted-foreground">{s.label}</p>
                  <p className="mt-1 text-xl font-semibold">{fill(t.orders, { n: s.count })}</p>
                  <p className="text-sm text-muted-foreground">{rp(s.amount)}</p>
                </div>
                {i < stages.length - 1 && (
                  <ArrowRight className="size-4 shrink-0 rotate-90 text-muted-foreground sm:rotate-0" />
                )}
              </li>
            ))}
          </ol>
          {d.recentOrders.length > 0 ? (
            <div>
              <p className="text-sm font-medium">{t.recent}</p>
              <RowList
                rows={d.recentOrders.map((o) => ({
                  key: o.id,
                  title: o.customer,
                  sub: [o.createdAt.toLocaleDateString(dateLocale, { day: "numeric", month: "short" }), o.reason]
                    .filter(Boolean)
                    .join(" · "),
                  value: rp(o.amount),
                  valueSub: statusText[o.status].label,
                  valueTone: statusText[o.status].tone,
                }))}
              />
            </div>
          ) : (
            <Empty>{t.noOrders}</Empty>
          )}
        </Panel>
        <ArrivedPanel
          dict={dict}
          locale={locale}
          action={{ href: "/salesman/stock", label: t.stockLink }}
          showNames={false}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title={t.collectTitle} hint={t.collectHint} action={{ href: "/salesman/customers", label: t.myToko }}>
          {!d.linked ? (
            <Empty>{dict.myToko.notLinked}</Empty>
          ) : d.overdue.length === 0 ? (
            <Empty done>{t.collectNone}</Empty>
          ) : (
            <RowList
              rows={d.overdue.slice(0, 5).map((c) => ({
                key: c.id,
                title: c.name,
                value: rp(c.amount),
                valueSub:
                  c.daysLate === null
                    ? dict.common.openingBalance
                    : fill(t.daysLate, { n: c.daysLate }),
                valueTone: "bad",
                href: `/salesman/customers/${c.id}`,
              }))}
            />
          )}
        </Panel>

        <Panel title={t.visitTitle} hint={t.visitHint} action={{ href: "/salesman/customers", label: t.myToko }}>
          {!d.linked ? (
            <Empty>{dict.myToko.notLinked}</Empty>
          ) : d.tokoCount === 0 ? (
            <Empty>{t.noToko}</Empty>
          ) : d.quiet.length === 0 ? (
            <Empty done>{t.visitNone}</Empty>
          ) : (
            <RowList
              rows={d.quiet.slice(0, 5).map((c) => ({
                key: c.id,
                title: c.name,
                sub: c.daysSince === null ? t.neverOrdered : fill(t.lastOrder, { n: c.daysSince }),
                value: "",
                href: `/salesman/customers/${c.id}`,
              }))}
            />
          )}
        </Panel>

        <Panel
          title={t.bestTitle}
          hint={t.bestHint}
          action={{ href: "/salesman/stock", label: t.stockLink }}
          className="lg:col-span-2 xl:col-span-1"
        >
          {d.bestSellers.length === 0 ? (
            <Empty>{t.bestNone}</Empty>
          ) : (
            <BarList
              bars={d.bestSellers.map((p) => ({
                key: p.id,
                label: p.name,
                value: p.units,
                display: fill(t.sold, { n: p.units.toLocaleString("id-ID") }),
                sub: p.available > 0 ? fill(t.available, { n: p.available.toLocaleString("id-ID") }) : t.soldOut,
                subTone: p.available > 0 ? undefined : "bad",
              }))}
            />
          )}
        </Panel>
      </div>
    </div>
  );
}
