import Link from "next/link";
import { CopyButton } from "@/components/ui/copy-button";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR, formatNumber } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { COVER_DAYS, DEFAULT_LEAD_DAYS, SAFETY_DAYS } from "@/lib/reorder";
import { cn } from "@/lib/utils";
import { getReorderList } from "@/server/services/reorder.service";

type Group = Awaited<ReturnType<typeof getReorderList>>["groups"][number];

export default async function ReorderPage() {
  const [dict, { groups }] = await Promise.all([getDict(), getReorderList()]);
  const t = dict.reorder;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {fill(t.subtitle, { cover: COVER_DAYS, spare: SAFETY_DAYS })}
        </p>
      </div>
      {groups.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.none}
        </p>
      )}
      {groups.map((group) => (
        <Supplier key={group.supplier?.id ?? group.kind} group={group} dict={dict} />
      ))}
    </div>
  );
}

function Supplier({ group: { kind, supplier, rows }, dict }: { group: Group; dict: Dict }) {
  const t = dict.reorder;
  const cost = rows.reduce((sum, r) => sum + r.quantity * (r.unitCost ?? 0), 0);
  const notes = [
    supplier &&
      (supplier.leadDays === null
        ? fill(t.leadUnknown, { n: DEFAULT_LEAD_DAYS })
        : fill(t.lead, { n: supplier.leadDays })),
    kind === "unknown" && t.unknownHelp,
    kind === "selfMade" && t.selfMadeHelp,
    cost > 0 && fill(t.cost, { amount: formatIDR(cost) }),
  ].filter(Boolean);
  const name = supplier?.name ?? (kind === "selfMade" ? t.selfMade : t.unknown);
  const list = rows
    .map((r) => `- ${r.name} (${r.sku}): ${formatNumber(r.quantity)} ${t.pieces}`)
    .join("\n");

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-medium">
            {supplier ? (
              <Link href={`/suppliers/${supplier.id}`} className="hover:underline">
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          <p className="text-sm text-muted-foreground">{notes.join(" · ")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {supplier?.leadDays === null && (
            <LinkButton href={`/suppliers/${supplier.id}/edit`} variant="outline" size="sm">
              {t.setLead}
            </LinkButton>
          )}
          {kind === "selfMade" ? (
            <LinkButton href="/warehouse/assembly" variant="outline" size="sm">
              {dict.assembly.title}
            </LinkButton>
          ) : (
            <CopyButton text={`${name}\n${list}`} label={t.copy} done={t.copied} />
          )}
        </div>
      </div>
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="text-right">{t.available}</TableHead>
            <TableHead className="text-right">{t.perMonth}</TableHead>
            <TableHead className="text-right">{t.runsOut}</TableHead>
            <TableHead className="text-right">{t.minimum}</TableHead>
            <TableHead className="text-right">{kind === "selfMade" ? t.build : t.buy}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const perMonth = formatNumber(Math.round(r.perDay * 30));
            const left =
              r.available <= 0
                ? t.empty
                : r.daysLeft === null
                  ? "—"
                  : r.daysLeft === 0
                    ? dict.common.today
                    : r.daysLeft > 90
                      ? fill(t.overDays, { n: 90 })
                      : fill(t.inDays, { n: r.daysLeft });
            const urgent = r.available <= 0 || (r.daysLeft !== null && r.daysLeft <= 7);
            return (
              <TableRow key={r.id}>
                <TableCell className="whitespace-normal">
                  <Link href={`/products/${r.id}/edit`} className="font-medium hover:underline">
                    {r.name}
                  </Link>
                  <span className="block font-mono text-xs text-muted-foreground">{r.sku}</span>
                  <span className="block text-xs text-muted-foreground sm:hidden">
                    {[
                      `${t.available}: ${formatNumber(r.available)}`,
                      `${t.perMonth}: ${perMonth}`,
                      r.minStock !== null && `${t.minimum}: ${formatNumber(r.minStock)}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <span className={cn("block text-xs sm:hidden", urgent && "text-destructive")}>
                    {t.runsOut}: {left}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:hidden">
                  {formatNumber(r.available)}
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:hidden">{perMonth}</TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums max-sm:hidden",
                    urgent && "font-medium text-destructive"
                  )}
                >
                  {left}
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:hidden">
                  {r.minStock === null ? "—" : formatNumber(r.minStock)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatNumber(r.quantity)} {t.pieces}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </section>
  );
}
