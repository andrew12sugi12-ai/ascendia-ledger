import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, CircleAlert, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Building blocks shared by the four role dashboards. Every row lets its text
// column shrink (min-w-0) and keeps figures on one line (shrink-0), so a long
// customer name wraps instead of pushing out of its card.

export type Tone = "sales" | "good" | "warn" | "bad" | "mute";

const FILL: Record<Tone, string> = {
  sales: "bg-viz-sales",
  good: "bg-viz-good",
  warn: "bg-viz-warn",
  bad: "bg-viz-bad",
  mute: "bg-viz-mute",
};

export function DashboardHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

/** A card that answers one question: the title asks it, the hint says how to read it. */
export function Panel({
  title,
  hint,
  action,
  className,
  children,
}: {
  title: string;
  hint?: string;
  action?: { href: string; label: string };
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-xl border bg-card p-4 sm:p-5", className)}>
      <div className="mb-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 text-base font-medium">{title}</h2>
          {action && (
            <Link
              href={action.href}
              className="mt-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              {action.label}
              <ArrowRight className="size-3.5" />
            </Link>
          )}
        </div>
        {hint && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-4">{children}</div>
    </section>
  );
}

export function Kpi({
  label,
  value,
  note,
  noteTone,
  icon: Icon,
}: {
  label: string;
  value: string;
  note: string;
  noteTone?: "good" | "bad";
  icon: LucideIcon;
}) {
  return (
    <div className="min-w-0 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4 shrink-0" />
        <span className="min-w-0">{label}</span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight break-words">{value}</p>
      <p
        className={cn(
          "mt-1 text-sm text-muted-foreground",
          noteTone === "good" && "text-emerald-700 dark:text-emerald-400",
          noteTone === "bad" && "text-red-700 dark:text-red-400"
        )}
      >
        {note}
      </p>
    </div>
  );
}

/** The one-sentence answer to a panel's question, above the chart that backs it up. */
export function Takeaway({ children }: { children: React.ReactNode }) {
  return <p className="text-sm font-medium">{children}</p>;
}

export function Empty({ children, done }: { children: React.ReactNode; done?: boolean }) {
  return (
    <div className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
      {done && <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />}
      <span>{children}</span>
    </div>
  );
}

const STATUS: Record<"bad" | "warn" | "info" | "ok", { icon: LucideIcon; cls: string }> = {
  bad: { icon: CircleAlert, cls: "text-red-600 dark:text-red-400" },
  warn: { icon: AlertTriangle, cls: "text-amber-600 dark:text-amber-400" },
  info: { icon: Info, cls: "text-muted-foreground" },
  ok: { icon: CheckCircle2, cls: "text-emerald-600 dark:text-emerald-400" },
};

export type StatusItem = {
  status: keyof typeof STATUS;
  text: string;
  detail?: string;
  href?: string;
};

/** Plain sentences with an icon for severity; each links to where it is dealt with. */
export function StatusList({ items }: { items: StatusItem[] }) {
  return (
    <ul className="divide-y">
      {items.map((item, i) => {
        const { icon: Icon, cls } = STATUS[item.status];
        const body = (
          <>
            <Icon className={cn("mt-0.5 size-4 shrink-0", cls)} />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{item.text}</span>
              {item.detail && <span className="block text-sm text-muted-foreground">{item.detail}</span>}
            </span>
          </>
        );
        return (
          <li key={i}>
            {item.href ? (
              <Link href={item.href} className="-mx-2 flex items-start gap-3 rounded-md px-2 py-2.5 hover:bg-muted">
                {body}
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              </Link>
            ) : (
              <div className="flex items-start gap-3 py-2.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type Row = {
  key: string;
  title: string;
  sub?: string;
  value: string;
  valueSub?: string;
  valueTone?: "bad" | "warn" | "good";
  href?: string;
};

/** Name on the left, figure on the right. */
export function RowList({ rows }: { rows: Row[] }) {
  return (
    <ul className="divide-y">
      {rows.map((r) => {
        const body = (
          <>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm font-medium break-words">{r.title}</span>
              {r.sub && <span className="block text-xs text-muted-foreground">{r.sub}</span>}
            </span>
            <span className="shrink-0 text-right">
              <span className="block whitespace-nowrap text-sm font-medium tabular-nums">{r.value}</span>
              {r.valueSub && (
                <span
                  className={cn(
                    "block whitespace-nowrap text-xs text-muted-foreground",
                    r.valueTone === "bad" && "text-red-700 dark:text-red-400",
                    r.valueTone === "warn" && "text-amber-700 dark:text-amber-400",
                    r.valueTone === "good" && "text-emerald-700 dark:text-emerald-400"
                  )}
                >
                  {r.valueSub}
                </span>
              )}
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link href={r.href} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
                {body}
              </Link>
            ) : (
              <div className="flex items-center gap-3 py-2">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type Bar = {
  key: string;
  label: string;
  value: number;
  display: string;
  sub?: string;
  subTone?: "bad";
  tone?: Tone;
  /** 0–100: a tick on the bar, e.g. where the target pace is today. */
  marker?: number;
  href?: string;
};

/** Ranked bars on a shared scale, or on their own `max` when each has its own limit. */
export function BarList({ bars, max }: { bars: Bar[]; max?: number }) {
  const scale = max ?? Math.max(1, ...bars.map((b) => b.value));
  return (
    <ul className="space-y-3">
      {bars.map((b) => (
        <li key={b.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            {b.href ? (
              <Link href={b.href} className="line-clamp-2 min-w-0 break-words underline-offset-2 hover:underline">
                {b.label}
              </Link>
            ) : (
              <span className="line-clamp-2 min-w-0 break-words">{b.label}</span>
            )}
            <span className="shrink-0 whitespace-nowrap font-medium tabular-nums">{b.display}</span>
          </div>
          <Meter pct={(b.value / scale) * 100} tone={b.tone ?? "sales"} marker={b.marker} className="mt-1.5" />
          {b.sub && (
            <p className={cn("mt-1 text-xs text-muted-foreground", b.subTone === "bad" && "text-red-700 dark:text-red-400")}>
              {b.sub}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Meter({
  pct,
  tone,
  marker,
  className,
  thick,
}: {
  pct: number;
  tone: Tone;
  marker?: number;
  className?: string;
  thick?: boolean;
}) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <div className={cn("relative rounded-full bg-muted", thick ? "h-3" : "h-2", className)}>
      {width > 0 && (
        <div
          className={cn("h-full min-w-1 rounded-full", FILL[tone])}
          style={{ width: `${width}%` }}
        />
      )}
      {marker !== undefined && (
        <div
          className="absolute -inset-y-1 w-0.5 rounded-full bg-foreground"
          style={{ left: `min(${Math.min(100, marker)}%, calc(100% - 2px))` }}
        />
      )}
    </div>
  );
}

/** One total split into parts: a thin bar over a list that names each part. */
export function SplitBar({
  parts,
}: {
  parts: { label: string; value: number; display: string; tone: Tone }[];
}) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-2 gap-0.5 overflow-hidden rounded-full">
        {shown.map((p) => (
          <div key={p.label} className={cn("min-w-1", FILL[p.tone])} style={{ flex: `${p.value} 1 0%` }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5">
        {parts.map((p) => (
          <li key={p.label} className="flex items-baseline gap-2 text-sm">
            <span className={cn("size-2.5 shrink-0 rounded-sm", FILL[p.tone])} />
            <span className="min-w-0 flex-1 text-muted-foreground">{p.label}</span>
            <span className="shrink-0 whitespace-nowrap font-medium tabular-nums">{p.display}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export type BridgeStep = {
  label: string;
  /** Signed for the steps in between; the running total for `start` and `end`. */
  value: number;
  display: string;
  kind: "start" | "step" | "end";
};

/**
 * Walks from one figure to another: start, what was added or taken away, and
 * what is left. Each bar begins where the previous one ended.
 */
export function Bridge({ steps }: { steps: BridgeStep[] }) {
  const spans = steps.map((s, i) => {
    if (s.kind !== "step") return { from: 0, to: s.value };
    const before = steps.slice(0, i).reduce((t, p) => t + p.value, 0);
    return { from: before, to: before + s.value };
  });
  const lo = Math.min(0, ...spans.flatMap((s) => [s.from, s.to]));
  const hi = Math.max(0, ...spans.flatMap((s) => [s.from, s.to]));
  const range = hi - lo || 1;
  const at = (v: number) => ((v - lo) / range) * 100;

  return (
    <ul className="space-y-3">
      {steps.map((s, i) => {
        const { from, to } = spans[i];
        const left = at(Math.min(from, to));
        const width = at(Math.max(from, to)) - left;
        const tone: Tone =
          s.kind === "end" ? (s.value >= 0 ? "good" : "bad") : s.kind === "start" || s.value > 0 ? "sales" : "mute";
        return (
          <li key={s.label} className={cn(s.kind === "end" && "border-t pt-3")}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className={cn("min-w-0", s.kind === "end" ? "font-semibold" : "text-muted-foreground")}>
                {s.label}
              </span>
              <span
                className={cn(
                  "shrink-0 whitespace-nowrap tabular-nums",
                  s.kind === "end" ? "font-semibold" : "font-medium"
                )}
              >
                {s.display}
              </span>
            </div>
            <div className="relative mt-1.5 h-2">
              {/* Zero line, only when something actually drops below it. */}
              {lo < 0 && (
                <div className="absolute -inset-y-1 w-px bg-muted-foreground/40" style={{ left: `${at(0)}%` }} />
              )}
              {s.value !== 0 && (
                <div
                  className={cn("absolute inset-y-0 min-w-1 rounded-sm", FILL[tone])}
                  style={{ left: `min(${left}%, calc(100% - 4px))`, width: `${width}%` }}
                />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
