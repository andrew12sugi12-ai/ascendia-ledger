"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { cn } from "@/lib/utils";
import { pairBankAction } from "@/server/actions/bank.actions";
import type { BankMatching } from "@/server/services/bank.service";

type Line = BankMatching["open"]["lines"][number];
type Entry = BankMatching["open"]["entries"][number];
type Item = { side: "bank"; row: Line } | { side: "books"; row: Entry };

const day = (d: Date) => d.toLocaleDateString("id-ID");
const cents = (n: number) => Math.round(n * 100) / 100;

function Amount({ value }: { value: number }) {
  const t = useI18n().dict.bank;
  return (
    <>
      {formatIDR(Math.abs(value))}
      <span className={cn("block text-xs", value > 0 ? "text-success" : "text-muted-foreground")}>
        {value > 0 ? t.moneyIn : t.moneyOut}
      </span>
    </>
  );
}

function EntryName({ entry }: { entry: Entry }) {
  const { dict } = useI18n();
  const details = [dict.journal.sourceLabels[entry.sourceType], entry.reference, entry.party];
  return (
    <>
      <Link href={`/journal-entries/${entry.id}`} className="font-medium hover:underline">
        {entry.memo || dict.journal.noMemo}
      </Link>
      <span className="block text-xs text-muted-foreground">
        {details.filter(Boolean).join(" · ")}
      </span>
    </>
  );
}

/** What the bank and the books don't agree on, each with a way to settle it. */
export function OpenItems({ data }: { data: BankMatching }) {
  const { dict } = useI18n();
  const t = dict.bank;
  const [item, setItem] = useState<Item | null>(null);
  const settle = (next: Item) => (
    <Button type="button" variant="outline" size="xs" onClick={() => setItem(next)}>
      {t.settle}
    </Button>
  );

  return (
    <>
      {data.onlyBank.length > 0 && (
        <Section title={fill(t.onlyBank, { n: data.onlyBank.length })} help={t.onlyBankHelp}>
          <SimpleRows
            rows={data.onlyBank.map((row) => ({
              row,
              name: <span className="wrap-anywhere">{row.description || t.noDescription}</span>,
              action: settle({ side: "bank", row }),
            }))}
          />
        </Section>
      )}

      {data.similar.length > 0 && (
        <Section title={fill(t.similar, { n: data.similar.length })} help={t.similarHelp}>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>{t.atBank}</TableHead>
                <TableHead className="text-right">{dict.common.amount}</TableHead>
                <TableHead>{t.inErp}</TableHead>
                <TableHead className="text-right">{dict.common.amount}</TableHead>
                <TableHead className="text-right">{t.difference}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.similar.map(({ line, entry }) => (
                <TableRow key={line.id} className="[&_td]:align-top">
                  <TableCell className="whitespace-normal">
                    <span className="text-xs text-muted-foreground">
                      <span className="sm:hidden">{t.atBank}, </span>
                      {day(line.date)}
                    </span>
                    <span className="block wrap-anywhere">
                      {line.description || t.noDescription}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Amount value={line.amount} />
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <span className="block text-xs text-muted-foreground">
                      <span className="sm:hidden">{t.inErp}, </span>
                      {day(entry.date)}
                    </span>
                    <EntryName entry={entry} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Amount value={entry.amount} />
                  </TableCell>
                  <TableCell className="text-right font-medium text-destructive tabular-nums max-sm:text-left">
                    <span className="font-normal text-muted-foreground sm:hidden">
                      {t.difference}:{" "}
                    </span>
                    {formatIDR(Math.abs(cents(line.amount - entry.amount)))}
                  </TableCell>
                  <TableCell className="text-right">
                    {settle({ side: "bank", row: line })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      {data.onlyBooks.length > 0 && (
        <Section title={fill(t.onlyBooks, { n: data.onlyBooks.length })} help={t.onlyBooksHelp}>
          <SimpleRows
            rows={data.onlyBooks.map((row) => ({
              row,
              name: <EntryName entry={row} />,
              action: settle({ side: "books", row }),
            }))}
          />
        </Section>
      )}

      {item && (
        <SettleDialog
          key={item.row.id}
          item={item}
          partners={item.side === "bank" ? data.open.entries : data.open.lines}
          onClose={() => setItem(null)}
        />
      )}
    </>
  );
}

function Section({
  title,
  help,
  children,
}: {
  title: string;
  help: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-medium">{title}</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">{help}</p>
      </div>
      {children}
    </section>
  );
}

function SimpleRows({
  rows,
}: {
  rows: { row: Line | Entry; name: React.ReactNode; action: React.ReactNode }[];
}) {
  const { dict } = useI18n();
  return (
    <Table cards>
      <TableHeader>
        <TableRow>
          <TableHead className="w-28">{dict.common.date}</TableHead>
          <TableHead>{dict.common.description}</TableHead>
          <TableHead className="text-right">{dict.common.amount}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ row, name, action }) => (
          <TableRow key={row.id} className="[&_td]:align-top">
            <TableCell className="max-sm:hidden">{day(row.date)}</TableCell>
            <TableCell className="whitespace-normal">
              <span className="block text-xs text-muted-foreground sm:hidden">{day(row.date)}</span>
              {name}
            </TableCell>
            <TableCell className="text-right tabular-nums max-sm:self-start">
              <Amount value={row.amount} />
            </TableCell>
            <TableCell className="text-right max-sm:col-span-2 max-sm:text-left">
              {action}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/**
 * Two ways out: record what is missing, or point out what it belongs to. The
 * second is for one transfer that pays several invoices, or money that arrived
 * much later than it was recorded.
 */
function SettleDialog({
  item,
  partners,
  onClose,
}: {
  item: Item;
  partners: (Line | Entry)[];
  onClose: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.bank;
  const { run, busy } = useAction();
  const [chosen, setChosen] = useState<string[]>([]);
  const { row, side } = item;

  // The same direction first, and what is nearest in time on top.
  const distance = (p: Line | Entry) =>
    (p.amount > 0 === row.amount > 0 ? 0 : 1e6) +
    Math.abs(p.date.getTime() - row.date.getTime()) / 86_400_000;
  const choices = [...partners].sort((a, b) => distance(a) - distance(b));
  const sum = cents(
    partners.filter((p) => chosen.includes(p.id)).reduce((s, p) => s + p.amount, 0)
  );
  const missing = cents(row.amount - sum);

  const toggle = (id: string) =>
    setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  const pair = () =>
    run(
      () =>
        pairBankAction(
          side === "bank"
            ? { lineIds: [row.id], entryIds: chosen }
            : { lineIds: chosen, entryIds: [row.id] }
        ),
      () => {
        toast.success(t.paired);
        onClose();
      }
    );

  const record =
    row.amount > 0
      ? [
          { label: t.asReceipt, href: `/payments/new?type=CUSTOMER_RECEIPT&bankLine=${row.id}` },
          { label: t.asOther, href: `/journal-entries/new?bankLine=${row.id}` },
        ]
      : [
          { label: t.asExpense, href: `/expenses?bankLine=${row.id}` },
          { label: t.asSupplier, href: `/payments/new?type=SUPPLIER_PAYMENT&bankLine=${row.id}` },
          { label: t.asOther, href: `/journal-entries/new?bankLine=${row.id}` },
        ];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="pr-8 tabular-nums">
            {row.amount > 0 ? t.moneyIn : t.moneyOut} {formatIDR(Math.abs(row.amount))}
          </DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {day(row.date)} ·{" "}
            {item.side === "bank"
              ? item.row.description || t.noDescription
              : item.row.memo || dict.journal.noMemo}
          </DialogDescription>
        </DialogHeader>

        {side === "bank" ? (
          <div className="space-y-2">
            <p className="font-medium">{t.notRecorded}</p>
            <div className="flex flex-wrap gap-2">
              {record.map((r) => (
                <LinkButton key={r.label} href={r.href} variant="outline" size="sm">
                  {r.label}
                </LinkButton>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p>{t.wrongEntry}</p>
            <LinkButton href={`/journal-entries/${row.id}`} variant="outline" size="sm">
              {t.openEntry}
            </LinkButton>
          </div>
        )}

        <div className="min-w-0 space-y-2 border-t pt-4">
          <p className="font-medium">{side === "bank" ? t.pickEntries : t.pickLines}</p>
          {choices.length === 0 ? (
            <p className="text-muted-foreground">{t.noPartners}</p>
          ) : (
            <ul className="max-h-64 divide-y overflow-y-auto rounded-md border">
              {choices.map((p) => (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-start gap-3 px-3 py-2 hover:bg-muted/50">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 shrink-0"
                      checked={chosen.includes(p.id)}
                      onChange={() => toggle(p.id)}
                    />
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {"memo" in p ? p.memo || dict.journal.noMemo : p.description || t.noDescription}
                      <span className="block text-xs text-muted-foreground">
                        {[day(p.date), "party" in p && p.party].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <Amount value={p.amount} />
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        {choices.length > 0 && (
          <DialogFooter className="items-center sm:justify-between">
            <p className={cn("tabular-nums", chosen.length > 0 && missing !== 0 && "text-destructive")}>
              {chosen.length === 0
                ? t.pickHint
                : missing === 0
                  ? t.sameAmount
                  : fill(t.stillApart, { amount: formatIDR(Math.abs(missing)) })}
            </p>
            <Button
              type="button"
              disabled={busy || chosen.length === 0 || missing !== 0}
              onClick={pair}
            >
              {busy ? dict.common.saving : t.pair}
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
