import { notFound } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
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
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { businessDay } from "@/lib/report-dates";
import { deleteJournalEntryAction } from "@/server/actions/journal.actions";
import {
  getJournalEntry,
  getJournalOrigin,
  type JournalOrigin,
} from "@/server/services/journal.service";

/** What an automatic entry belongs to, and the page to change it on. */
function originLink(origin: JournalOrigin, date: Date, t: Dict["journal"]): [string, string?] {
  switch (origin.kind) {
    case "purchase":
      return [t.originPurchase, `/purchases/${origin.pageId}`];
    case "landedCost":
      return [t.originLandedCost, `/purchases/${origin.pageId}`];
    case "sale":
      return [t.originSale, `/sales/${origin.pageId}`];
    case "return":
      return [t.originReturn, `/returns/${origin.pageId}`];
    case "payment":
      return [t.originPayment, `/payments?q=${origin.pageId}`];
    case "loan":
    case "loanPayment":
      return [t.originLoan, `/liabilities/loans/${origin.pageId}`];
    case "payroll":
      return [t.originPayroll, `/liabilities/payroll/${origin.pageId}`];
    case "asset":
    case "depreciation":
      return [t.originAsset, `/assets/${origin.pageId}`];
    case "assembly":
      return [t.originAssembly, "/warehouse/assembly"];
    case "claim":
      return [t.originClaim, `/expenses?month=${businessDay(date).slice(0, 7)}`];
    case "rebate":
      return [t.originRebate, "/customers"];
    case "adjustment":
      return [t.originAdjustment];
    case "opening":
      return [t.originOpening];
    case "free":
      return [""];
  }
}

export default async function JournalEntryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [dict, session, { id }] = await Promise.all([getDict(), auth(), params]);
  const t = dict.journal;
  const entry = await getJournalEntry(id);
  if (!entry) notFound();

  const origin = await getJournalOrigin(entry);
  const [originLabel, originHref] = originLink(origin, entry.date, t);
  const date = entry.date.toLocaleDateString("id-ID");
  const total = (side: "debit" | "credit") =>
    entry.lines.reduce((sum, l) => sum + Number(l[side]), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.entryTitle}</h1>
          <p className="text-sm text-muted-foreground">
            {date} · {entry.memo || t.noMemo}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="secondary">{t.sourceLabels[entry.sourceType]}</Badge>
          {origin.kind === "free" && (
            <LinkButton href={`/journal-entries/${id}/edit`} variant="outline" size="sm">
              {dict.common.edit}
            </LinkButton>
          )}
          {origin.kind === "free" && session?.user.role === "ADMIN" && (
            <ConfirmDeleteButton
              action={deleteJournalEntryAction.bind(null, id)}
              description={`${entry.memo || t.entryTitle} — ${date}`}
              redirectTo="/journal-entries"
            />
          )}
        </div>
      </div>

      {origin.kind !== "free" && (
        <p className="rounded-md border bg-muted/30 px-4 py-3 text-sm">
          <span className="text-muted-foreground">{t.automatic}</span>{" "}
          {originHref ? (
            <Link href={originHref} className="font-medium underline">
              {originLabel}
            </Link>
          ) : (
            originLabel
          )}
        </p>
      )}
      {entry.reference && (
        <p className="text-sm text-muted-foreground">
          {dict.common.reference}: {entry.reference}
        </p>
      )}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.account}</TableHead>
            <TableHead className="hidden md:table-cell">{dict.common.description}</TableHead>
            <TableHead className="text-right">{dict.common.debit}</TableHead>
            <TableHead className="text-right">{dict.common.credit}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entry.lines.map((line) => (
            <TableRow key={line.id}>
              <TableCell className="whitespace-normal">
                {line.account.code} — {line.account.name}
                {line.description && (
                  <p className="text-xs text-muted-foreground md:hidden">{line.description}</p>
                )}
              </TableCell>
              <TableCell className="hidden whitespace-normal text-muted-foreground md:table-cell">
                {line.description || "—"}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {Number(line.debit) > 0 ? formatIDR(line.debit) : ""}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {Number(line.credit) > 0 ? formatIDR(line.credit) : ""}
              </TableCell>
            </TableRow>
          ))}
          {entry.lines.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-muted-foreground">
                {t.noLines}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>{dict.common.total}</TableCell>
            <TableCell className="hidden md:table-cell" />
            <TableCell className="text-right tabular-nums">{formatIDR(total("debit"))}</TableCell>
            <TableCell className="text-right tabular-nums">{formatIDR(total("credit"))}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>

      <p className="text-sm text-muted-foreground">
        {fill(t.createdByOn, {
          name: entry.createdBy.name,
          date: entry.createdAt.toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
        })}
      </p>
    </div>
  );
}
