import Link from "next/link";
import { ExcelButton } from "@/components/reports/excel-button";
import { PrintButton } from "@/components/reports/print-button";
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
import { getDict } from "@/lib/i18n/server";
import type { LedgerEntry } from "@/server/services/balances.service";

/** Kartu Piutang or Kartu Hutang: every movement, with the balance after it. */
export async function KartuLedger({
  title,
  subtitle,
  entries,
  balance,
  exportHref,
}: {
  title: string;
  subtitle: string;
  entries: LedgerEntry[];
  balance: number;
  // When set, the download button streams a formatted Excel file from this URL
  // instead of printing the whole page.
  exportHref?: string;
}) {
  const dict = await getDict();
  const t = dict.contacts;
  const reference = (e: LedgerEntry) =>
    e.href && e.ref ? (
      <Link
        href={e.href}
        className="text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
      >
        {e.ref}
      </Link>
    ) : (
      e.ref
    );

  return (
    <section className="rounded-xl border bg-card p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-medium">{title}</h2>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
        {exportHref ? <ExcelButton href={exportHref} /> : <PrintButton />}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{t.description}</TableHead>
            <TableHead className="hidden sm:table-cell">{dict.common.reference}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{dict.common.debit}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{dict.common.credit}</TableHead>
            <TableHead className="text-right">{t.runningBalance}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e, i) => {
            const date = e.date?.toLocaleDateString("id-ID");
            return (
              <TableRow key={i}>
                <TableCell className="hidden sm:table-cell">{date ?? "—"}</TableCell>
                <TableCell className="whitespace-normal">
                  {e.description}
                  <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground sm:hidden">
                    {date && <span>{date}</span>}
                    {reference(e)}
                  </span>
                </TableCell>
                <TableCell className="hidden whitespace-normal text-muted-foreground sm:table-cell">
                  {reference(e) || "—"}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {e.debit ? formatIDR(e.debit) : ""}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {e.credit ? formatIDR(e.credit) : ""}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatIDR(e.balance)}
                  <span className="block text-xs font-normal text-muted-foreground sm:hidden">
                    {e.debit
                      ? `${dict.common.debit} ${formatIDR(e.debit)}`
                      : `${dict.common.credit} ${formatIDR(e.credit)}`}
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
          {entries.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                {t.ledgerEmpty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {entries.length > 0 && (
          <TableFooter>
            <TableRow>
              <TableCell>{t.runningBalance}</TableCell>
              <TableCell colSpan={4} className="hidden sm:table-cell" />
              <TableCell className="text-right font-semibold tabular-nums">
                {formatIDR(balance)}
              </TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </section>
  );
}
