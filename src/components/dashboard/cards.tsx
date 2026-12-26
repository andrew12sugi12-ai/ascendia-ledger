import type { LucideIcon } from "lucide-react";

export function StatCard({
  label,
  value,
  icon: Icon,
  tint,
  sub,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tint: string;
  sub?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className={`flex size-9 items-center justify-center rounded-lg ${tint}`}>
          <Icon className="size-5" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {sub != null && <div className="mt-1 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

// A small +/- delta chip comparing a value against a prior period.
export function DeltaChip({ pct }: { pct: number | null }) {
  if (pct === null || !Number.isFinite(pct)) return null;
  const up = pct >= 0;
  const cls = up
    ? "text-emerald-600 dark:text-emerald-400"
    : "text-red-600 dark:text-red-400";
  const sign = up ? "+" : "";
  return (
    <span className={`font-medium ${cls}`}>
      {sign}
      {pct.toFixed(0)}%
    </span>
  );
}

export function DuePill({ days, dict }: { days: number | null; dict: Record<string, string> }) {
  if (days === null) return <span className="text-xs text-muted-foreground">—</span>;
  let cls = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";
  let text = dict.dueIn.replace("{n}", String(days));
  if (days < 0) {
    cls = "bg-red-500/10 text-red-600 dark:text-red-400";
    text = dict.overdueBy.replace("{n}", String(Math.abs(days)));
  } else if (days === 0) {
    cls = "bg-amber-500/10 text-amber-600 dark:text-amber-400";
    text = dict.dueToday;
  } else if (days <= 7) {
    cls = "bg-amber-500/10 text-amber-600 dark:text-amber-400";
  }
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{text}</span>;
}
