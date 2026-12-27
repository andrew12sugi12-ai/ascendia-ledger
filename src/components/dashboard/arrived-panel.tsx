import { Empty, Panel, RowList } from "@/components/dashboard/parts";
import type { Dict, Locale } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { reportToday } from "@/lib/report-dates";
import { listRecentArrivals } from "@/server/services/warehouse.service";

const DAYS = 7;
const SHOWN = 5;

/** What the warehouse counted in lately. On every role's dashboard, without prices. */
export async function ArrivedPanel({
  dict,
  locale,
  action,
  showNames = true,
  className,
}: {
  dict: Dict;
  locale: Locale;
  action: { href: string; label: string };
  /** Salesmen see what arrived, not from which supplier or toko. */
  showNames?: boolean;
  className?: string;
}) {
  const t = dict.arrivedPanel;
  const today = reportToday();
  const rows = await listRecentArrivals(DAYS);
  const day = (value: string) =>
    value === today
      ? t.today
      : new Date(value).toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        });
  const list = rows.map((r) => ({
    key: r.key,
    title: r.name,
    sub: [
      r.sku,
      r.kind === "return"
        ? showNames
          ? fill(t.returnedBy, { name: r.from.join(", ") })
          : t.returned
        : showNames && r.from.join(", "),
      r.damaged > 0 && fill(t.damaged, { n: r.damaged.toLocaleString("id-ID") }),
    ]
      .filter(Boolean)
      .join(" · "),
    value: fill(t.units, { n: r.units.toLocaleString("id-ID") }),
    valueSub: day(r.day),
    valueTone: r.day === today ? ("good" as const) : undefined,
  }));
  return (
    <Panel
      title={t.title}
      hint={fill(t.hint, { n: DAYS })}
      action={rows.length > 0 ? action : undefined}
      className={className}
    >
      {rows.length === 0 ? (
        <Empty>{fill(t.none, { n: DAYS })}</Empty>
      ) : (
        <>
          <RowList rows={list.slice(0, SHOWN)} />
          {rows.length > SHOWN && (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">
                {fill(t.more, { n: rows.length - SHOWN })}
              </summary>
              <RowList rows={list.slice(SHOWN)} />
            </details>
          )}
        </>
      )}
    </Panel>
  );
}
