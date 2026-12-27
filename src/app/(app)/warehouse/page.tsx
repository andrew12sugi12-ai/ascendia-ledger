import { getDict, getLocale } from "@/lib/i18n/server";
import { fill } from "@/lib/i18n/fill";
import { getWarehouseDashboard } from "@/server/services/dashboard-warehouse.service";
import { ArrivedPanel } from "@/components/dashboard/arrived-panel";
import { ColumnChart } from "@/components/dashboard/column-chart";
import {
  BarList,
  DashboardHeader,
  Empty,
  Panel,
  RowList,
  Takeaway,
  type Row,
} from "@/components/dashboard/parts";

const SHOWN = 4;

export default async function WarehousePage() {
  const [dict, locale] = await Promise.all([getDict(), getLocale()]);
  const t = dict.whDash;
  const dateLocale = locale === "id" ? "id-ID" : "en-GB";
  const d = await getWarehouseDashboard();

  const num = (n: number) => n.toLocaleString("id-ID");
  // `{n|unit|units}` needs the raw number, so only group digits when it matters.
  const count = (template: string, n: number) =>
    fill(template.replace("{n}", num(n)), { n });

  const waited = (days: number): Pick<Row, "valueSub" | "valueTone"> => ({
    valueSub: days === 0 ? t.today : fill(t.waiting, { n: days }),
    valueTone: days >= 7 ? "bad" : days >= 3 ? "warn" : undefined,
  });
  const expected = (date: Date | null, late: boolean): Pick<Row, "valueSub" | "valueTone"> => ({
    valueSub: date
      ? fill(late ? t.expectedLate : t.expectedOn, { date: date.toLocaleDateString("id-ID") })
      : t.expectedUnknown,
    valueTone: late ? "bad" : undefined,
  });

  const lanes = [
    {
      title: t.sendTitle,
      total: t.orders,
      none: t.sendNone,
      action: { href: "/warehouse/deliveries", label: t.sendLink },
      rows: d.toSend.map((o) => ({
        ...o,
        ...waited(o.waiting),
        sub: [
          o.place,
          o.partly && t.restOnly,
          o.note ? fill(t.hasNote, { number: o.note }) : t.noNote,
        ]
          .filter(Boolean)
          .join(" · "),
      })),
    },
    {
      title: t.comingTitle,
      total: t.comingOrders,
      none: t.comingNone,
      action: { href: "/warehouse/receiving", label: t.comingLink },
      rows: d.coming.map((o) => ({
        ...o,
        ...expected(o.expectedDate, o.late),
        sub: `${o.number} · ${o.atPort ? dict.po.atPort : t.notAtPortYet}`,
      })),
    },
    {
      title: t.receiveTitle,
      total: t.deliveries,
      none: t.receiveNone,
      action: { href: "/warehouse/receiving", label: t.receiveLink },
      rows: d.toReceive.map((p) => ({ ...p, ...waited(p.waiting), sub: undefined })),
    },
    {
      title: t.returnTitle,
      total: t.returns,
      none: t.returnNone,
      action: { href: "/warehouse/returns", label: t.returnLink },
      rows: d.returns.map((r) => ({ ...r, ...waited(r.waiting), sub: undefined })),
    },
  ];

  const incoming = d.throughput.reduce((s, w) => s + w.incoming, 0);
  const sent = d.throughput.reduce((s, w) => s + w.sent, 0);
  // An order stuck for a week means "no", however good the totals look.
  const behind = incoming - sent > Math.max(2, incoming * 0.2) || (d.toSend[0]?.waiting ?? 0) >= 7;
  const shortDate = (x: Date) => x.toLocaleDateString(dateLocale, { day: "numeric", month: "short" });

  return (
    <div className="space-y-6">
      <DashboardHeader title={dict.warehouse.title} subtitle={t.subtitle} />

      <div className="grid gap-6 lg:grid-cols-2">
        {lanes.map((lane) => (
          <Panel key={lane.title} title={lane.title} action={lane.rows.length > 0 ? lane.action : undefined}>
            {lane.rows.length === 0 ? (
              <Empty done>{lane.none}</Empty>
            ) : (
              <>
                <div>
                  <p className="text-2xl font-semibold tracking-tight">{count(lane.total, lane.rows.length)}</p>
                  <p className="text-sm text-muted-foreground">
                    {count(t.totalUnits, lane.rows.reduce((s, r) => s + r.units, 0))}
                  </p>
                </div>
                <RowList
                  rows={lane.rows.slice(0, SHOWN).map((r) => ({
                    key: r.id,
                    title: r.name,
                    sub: r.sub,
                    value: count(t.units, r.units),
                    valueSub: r.valueSub,
                    valueTone: r.valueTone,
                    href: lane.action.href,
                  }))}
                />
                {lane.rows.length > SHOWN && (
                  <p className="text-sm text-muted-foreground">{fill(t.more, { n: lane.rows.length - SHOWN })}</p>
                )}
              </>
            )}
          </Panel>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={t.pickTitle} hint={t.pickHint}>
          {d.pickList.length === 0 ? (
            <Empty done>{t.pickNone}</Empty>
          ) : (
            <BarList
              bars={d.pickList.slice(0, 8).map((p) => ({
                key: p.id,
                label: p.name,
                value: p.units,
                display: count(t.units, p.units),
                sub: [p.sku, fill(t.pickFor, { n: p.orders }), p.parts > 0 && fill(t.pickKit, { n: p.parts })]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          )}
        </Panel>

        <Panel title={t.lowTitle} hint={t.lowHint} action={{ href: "/warehouse/stock", label: t.stockLink }}>
          {d.runningOut.length === 0 ? (
            <Empty done>{t.lowNone}</Empty>
          ) : (
            <RowList
              rows={d.runningOut.slice(0, 7).map((i) => ({
                key: i.id,
                title: i.name,
                sub: i.sku,
                value: i.available > 0 ? count(t.lowLeft, i.available) : t.lowOut,
                valueSub:
                  i.available <= 0 ? undefined : i.daysLeft < 1 ? t.lowDay : fill(t.lowDays, { n: i.daysLeft }),
                valueTone: i.daysLeft < 7 ? "bad" : "warn",
              }))}
            />
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <ArrivedPanel
          dict={dict}
          locale={locale}
          action={{ href: "/warehouse/receiving", label: dict.arrivedPanel.all }}
          className="lg:col-span-2 xl:col-span-1"
        />
        <Panel title={t.paceTitle} hint={t.paceHint}>
          {incoming + sent === 0 ? (
            <Empty>{t.paceNone}</Empty>
          ) : (
            <>
              <Takeaway>
                {fill(behind ? t.paceBad : t.paceGood, {
                  in: incoming,
                  out: sent,
                  left: d.toSend.length,
                  d: d.toSend[0]?.waiting ?? 0,
                })}
              </Takeaway>
              <ColumnChart
                unit="count"
                caption={t.paceTitle}
                series={[
                  { name: t.paceIn, tone: "mute" },
                  { name: t.paceOut, tone: "good" },
                ]}
                points={d.throughput.map((w, i) => ({
                  label: i === d.throughput.length - 1 ? t.thisWeek : shortDate(w.from),
                  title: `${shortDate(w.from)} – ${shortDate(w.to)}`,
                  values: [w.incoming, w.sent],
                }))}
              />
            </>
          )}
        </Panel>

        <Panel title={t.bikesTitle} hint={t.bikesHint} action={{ href: "/warehouse/assembly", label: t.bikesLink }}>
          {d.bikes.length === 0 ? (
            <Empty>{t.bikesNone}</Empty>
          ) : (
            <RowList
              rows={d.bikes.slice(0, 7).map((b) => ({
                key: b.id,
                title: b.name,
                sub: !b.limitedBy
                  ? t.bikesNoRecipe
                  : b.buildable > 0
                    ? fill(t.bikesBuild, { n: b.buildable, part: b.limitedBy })
                    : fill(t.bikesStuck, { part: b.limitedBy }),
                value: count(t.bikesReady, b.ready),
              }))}
            />
          )}
        </Panel>
      </div>
    </div>
  );
}
