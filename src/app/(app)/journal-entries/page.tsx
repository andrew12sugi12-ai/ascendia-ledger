import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { ListFilters } from "@/components/ui/list-filters";
import { Pager } from "@/components/ui/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { getDict } from "@/lib/i18n/server";
import { readListFilter, type SearchParams } from "@/lib/list-params";
import { listJournalEntries } from "@/server/services/journal.service";

export default async function JournalEntriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const filter = readListFilter(params);
  const { rows, total } = await listJournalEntries(filter);
  const filtered = !!(filter.q || filter.status || filter.from || filter.to);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{dict.journal.title}</h1>
        <LinkButton href="/journal-entries/new">{dict.journal.newEntry}</LinkButton>
      </div>
      <ListFilters
        placeholder={dict.journal.searchHint}
        statuses={Object.entries(dict.journal.sourceLabels).map(([id, label]) => ({ id, label }))}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{dict.common.memo}</TableHead>
            <TableHead className="hidden md:table-cell">{dict.journal.source}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead className="hidden lg:table-cell">{dict.common.createdBy}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((entry) => {
            const date = entry.date.toLocaleDateString("id-ID");
            const source = dict.journal.sourceLabels[entry.sourceType];
            return (
              <TableRow key={entry.id}>
                <TableCell className="hidden sm:table-cell">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link href={`/journal-entries/${entry.id}`} className="font-medium hover:underline">
                    {entry.memo || dict.journal.noMemo}
                  </Link>
                  <p className="text-xs text-muted-foreground md:hidden">
                    <span className="sm:hidden">{date} · </span>
                    {source}
                  </p>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <Badge variant="secondary">{source}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(entry.lines.reduce((sum, l) => sum + Number(l.debit), 0))}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {entry.createdBy.name}
                </TableCell>
              </TableRow>
            );
          })}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {filtered ? dict.list.nothing : dict.journal.noEntries}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <Pager page={filter.page} total={total} params={params} />
    </div>
  );
}
