import type { ReactNode } from "react";

/** The facts of a document, one per line. A row without a value is left out. */
export function Details({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
      {rows.map(
        ([label, value]) =>
          value && (
            <div key={label} className="flex gap-3">
              <dt className="w-32 shrink-0 text-muted-foreground">{label}</dt>
              <dd className="min-w-0 wrap-anywhere">{value}</dd>
            </div>
          )
      )}
    </dl>
  );
}
