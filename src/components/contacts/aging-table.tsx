import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import type { Aging } from "@/server/services/balances.service";

type Row = Aging & {
  id: string;
  name: string;
  /** A second line under the name, such as the region. */
  note?: string;
  href: string;
  /** Below zero when more was paid than billed. */
  balance: number;
  action?: React.ReactNode;
};

const BUCKETS = ["b0_30", "b31_60", "b61_90", "b90"] as const;

/** What every customer or supplier has open, split by how late it is. */
export async function AgingTable({ rows, empty }: { rows: Row[]; empty: string }) {
  const dict = await getDict();
  const t = dict.contacts;
  const sum = (key: keyof Aging) => rows.reduce((total, r) => total + r[key], 0);
  const label = (bucket: (typeof BUCKETS)[number]) => fill(t.daysBucket, { range: t[bucket] });
  // The last two mean that someone has to be called.
  const isLate = (bucket: string) => bucket === "b61_90" || bucket === "b90";

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{dict.common.name}</TableHead>
          {BUCKETS.map((b) => (
            <TableHead key={b} className="hidden text-right lg:table-cell">
              {label(b)}
            </TableHead>
          ))}
          <TableHead className="text-right">{t.totalDue}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="whitespace-normal">
              <Link href={r.href} className="font-medium underline-offset-2 hover:underline">
                {r.name}
              </Link>
              {r.note && <p className="text-xs text-muted-foreground">{r.note}</p>}
              {/* On a narrow screen the late amounts go here instead of in columns. */}
              {BUCKETS.slice(1).map(
                (b) =>
                  r[b] > 0 && (
                    <p
                      key={b}
                      className={cn(
                        "text-xs text-muted-foreground lg:hidden",
                        isLate(b) && "text-destructive"
                      )}
                    >
                      {label(b)}: {formatIDR(r[b])}
                    </p>
                  )
              )}
            </TableCell>
            {BUCKETS.map((b) => (
              <TableCell
                key={b}
                className={cn(
                  "hidden text-right tabular-nums lg:table-cell",
                  r[b] <= 0 && "text-muted-foreground",
                  r[b] > 0 && isLate(b) && "text-destructive"
                )}
              >
                {r[b] > 0 ? formatIDR(r[b]) : "—"}
              </TableCell>
            ))}
            <TableCell className="text-right font-medium tabular-nums">
              {r.total > 0 ? formatIDR(r.total) : <span className="text-muted-foreground">—</span>}
              {r.balance < 0 && (
                <p className="text-xs font-normal text-muted-foreground">
                  {fill(t.advance, { amount: formatIDR(-r.balance) })}
                </p>
              )}
            </TableCell>
            <TableCell className="text-right">{r.action}</TableCell>
          </TableRow>
        ))}
        {rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
              {empty}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
      {rows.length > 0 && (
        <TableFooter>
          <TableRow className="[&_td]:tabular-nums">
            <TableCell>{dict.common.total}</TableCell>
            {BUCKETS.map((b) => (
              <TableCell key={b} className="hidden text-right lg:table-cell">
                {formatIDR(sum(b))}
              </TableCell>
            ))}
            <TableCell className="text-right">{formatIDR(sum("total"))}</TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      )}
    </Table>
  );
}
