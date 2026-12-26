// Pure-SVG charts in the house style (server-rendered, no chart library).

function compactIDR(n: number) {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(".", ",")} M`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1).replace(".", ",")} jt`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)} rb`;
  return `${sign}${Math.round(abs)}`;
}

export type HBarRow = {
  label: string;
  value: number;
  meta?: string;
};

// Horizontal ranked bars — top customers, sales reps, etc.
export function HBarChart({ rows, tint = "fill-primary/80" }: { rows: HBarRow[]; tint?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-2.5">
      {rows.map((r, i) => {
        const pct = Math.max(2, (r.value / max) * 100);
        return (
          <div key={i} className="space-y-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="min-w-0 flex-1 truncate">{r.label}</span>
              {r.meta && <span className="shrink-0 text-xs text-muted-foreground">{r.meta}</span>}
              <span className="shrink-0 font-medium tabular-nums">{compactIDR(r.value)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className={`h-full rounded-full ${tint.replace("fill-", "bg-")}`} style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export type DonutSlice = { label: string; value: number; className: string };

// Donut with a centered headline + legend to the right. Values are clamped to
// be non-negative for the arc; the legend shows the true figures.
export function DonutChart({
  slices,
  centerValue,
  centerLabel,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
}) {
  const size = 140;
  const stroke = 20;
  const r = (size - stroke) / 2;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const total = Math.max(1, slices.reduce((s, sl) => s + Math.max(0, sl.value), 0));

  // Precompute each arc's length and starting offset (no mutation during render).
  const lens = slices.map((sl) => (Math.max(0, sl.value) / total) * circ);
  const arcs = slices.map((sl, i) => ({
    slice: sl,
    len: lens[i],
    start: lens.slice(0, i).reduce((s, l) => s + l, 0),
  }));

  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90">
          <circle cx={cx} cy={cy} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
          {arcs.map((arc, i) => (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              strokeWidth={stroke}
              strokeDasharray={`${arc.len} ${circ - arc.len}`}
              strokeDashoffset={-arc.start}
              className={arc.slice.className}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-semibold leading-none tracking-tight">{centerValue}</span>
          <span className="mt-1 text-[11px] text-muted-foreground">{centerLabel}</span>
        </div>
      </div>
      <div className="space-y-2">
        {slices.map((sl, i) => (
          <div key={i} className="flex items-center gap-2 text-sm">
            <span className={`size-2.5 rounded-sm ${sl.className.replace("stroke-", "bg-")}`} />
            <span className="text-muted-foreground">{sl.label}</span>
            <span className="ml-auto pl-4 font-medium tabular-nums">{compactIDR(sl.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
