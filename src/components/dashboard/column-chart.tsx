"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatIDR, formatIDRShort } from "@/lib/currency";
import { niceTicks } from "@/lib/dashboard-math";
import { useI18n } from "@/components/i18n-provider";

const FILL = {
  sales: "bg-viz-sales",
  good: "bg-viz-good",
  mute: "bg-viz-mute",
} as const;

export type ChartSeries = { name: string; tone: keyof typeof FILL };
export type ChartPoint = {
  label: string;
  /** Second line under the label, e.g. a date range. */
  sub?: string;
  /** Heading of the tooltip. */
  title: string;
  values: number[];
};

/**
 * Grouped columns on one zero-based axis. Built from HTML rather than SVG so
 * labels keep their size on a phone. Hovering, tapping or tabbing to a column
 * shows the exact figures, and each column reads them out to a screen reader.
 */
export function ColumnChart({
  points,
  series,
  unit,
  caption,
  target,
}: {
  points: ChartPoint[];
  series: ChartSeries[];
  unit: "idr" | "count";
  caption: string;
  target?: { value: number; label: string };
}) {
  const { locale } = useI18n();
  const [active, setActive] = useState<number | null>(null);

  const all = points.flatMap((p) => p.values);
  let ticks = niceTicks(Math.min(0, ...all), Math.max(0, target?.value ?? 0, ...all));
  if (unit === "count") ticks = [...new Set(ticks.map((t) => Math.ceil(t)))];
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const pos = (v: number) => ((v - lo) / (hi - lo)) * 100;

  const exact = (v: number) => (unit === "idr" ? formatIDR(v) : v.toLocaleString("id-ID"));
  const axis = (v: number) =>
    unit === "idr" ? formatIDRShort(v, locale, { tight: true }) : v.toLocaleString("id-ID");

  return (
    <figure className="min-w-0" aria-label={caption}>
      {(series.length > 1 || target) && (
        <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {series.map((s) => (
            <span key={s.name} className="inline-flex items-center gap-1.5">
              <span className={cn("size-2.5 rounded-sm", FILL[s.tone])} />
              {s.name}
            </span>
          ))}
          {target && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t-[1.5px] border-dashed border-muted-foreground" />
              {target.label}
            </span>
          )}
        </div>
      )}

      <div className="flex gap-2">
        <div
          aria-hidden="true"
          className="relative h-44 w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground"
        >
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute right-0 translate-y-1/2 whitespace-nowrap"
              style={{ bottom: `${pos(t)}%` }}
            >
              {axis(t)}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-44" onPointerLeave={() => setActive(null)}>
            {ticks.map((t) => (
              <div
                key={t}
                className={cn("absolute inset-x-0 border-t", t === 0 && "border-muted-foreground/50")}
                style={{ bottom: `${pos(t)}%` }}
              />
            ))}
            {target && (
              <div
                className="pointer-events-none absolute inset-x-0 z-10 border-t-[1.5px] border-dashed border-muted-foreground"
                style={{ bottom: `${pos(target.value)}%` }}
              />
            )}

            <div className="absolute inset-0 flex">
              {points.map((p, i) => (
                <div
                  key={i}
                  tabIndex={0}
                  role="img"
                  aria-label={`${p.title}: ${p.values.map((v, k) => `${series[k].name} ${exact(v)}`).join(", ")}`}
                  className={cn(
                    "relative flex min-w-0 flex-1 justify-center gap-0.5 rounded-md outline-none transition-colors",
                    active === i && "bg-foreground/5"
                  )}
                  onPointerEnter={() => setActive(i)}
                  onPointerDown={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  {p.values.map((v, k) => (
                    <div key={k} className="relative h-full w-full max-w-5">
                      {v !== 0 && (
                        <div
                          className={cn(
                            "absolute inset-x-0",
                            v > 0 ? "rounded-t-[4px]" : "rounded-b-[4px]",
                            FILL[series[k].tone]
                          )}
                          style={{
                            bottom: `${pos(Math.min(0, v))}%`,
                            height: `max(2px, ${pos(Math.max(0, v)) - pos(Math.min(0, v))}%)`,
                          }}
                        />
                      )}
                    </div>
                  ))}

                  {active === i && (
                    <div
                      className={cn(
                        "pointer-events-none absolute top-0 z-20 w-max max-w-56 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md",
                        i < points.length / 3
                          ? "left-0"
                          : i >= (points.length * 2) / 3
                            ? "right-0"
                            : "left-1/2 -translate-x-1/2"
                      )}
                    >
                      <p className="mb-1 text-muted-foreground">{p.title}</p>
                      {p.values.map((v, k) => (
                        <p key={k} className="flex items-center gap-2">
                          <span className={cn("h-0.5 w-3 shrink-0", FILL[series[k].tone])} />
                          <span className="font-semibold tabular-nums">{exact(v)}</span>
                          <span className="text-muted-foreground">{series[k].name}</span>
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="mt-2 flex" aria-hidden="true">
            {points.map((p, i) => (
              <div
                key={i}
                className={cn(
                  "min-w-0 flex-1 text-center text-[11px] leading-tight text-muted-foreground",
                  // Twelve month names don't fit on a phone: show every other one.
                  points.length > 8 && (points.length - 1 - i) % 2 === 1 && "invisible sm:visible"
                )}
              >
                {p.label}
                {p.sub && <span className="block">{p.sub}</span>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </figure>
  );
}
