import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { AccountFilter, StatementUpload } from "@/components/bank/bank-controls";
import { OpenItems } from "@/components/bank/open-items";
import { AddressDate } from "@/components/ui/address-filter";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { monthRange } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { deleteStatementAction, unpairBankAction } from "@/server/actions/bank.actions";
import { accountOption } from "@/server/services/accounts.service";
import { getBankMatching, listBankAccounts, type BankMatching } from "@/server/services/bank.service";

const day = (d: Date) => d.toLocaleDateString("id-ID");

export default async function BankPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string; month?: string }>;
}) {
  const [dict, accounts, params] = await Promise.all([
    getDict(),
    listBankAccounts(),
    searchParams,
  ]);
  const t = dict.bank;
  const { month } = monthRange(params.month);
  const account =
    accounts.find((a) => a.id === params.account) ??
    accounts.find((a) => a.statements > 0) ??
    accounts.find((a) => !/^kas\b/i.test(a.name)) ?? // a till has no statement
    accounts[0];
  const data = account && (await getBankMatching(account.id, month));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t.subtitle}</p>
      </div>
      {account && data && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <AccountFilter accounts={accounts.map(accountOption)} current={account.id} />
            <AddressDate
              name="month"
              type="month"
              fallback={monthRange().month}
              aria-label={dict.common.month}
              className="w-44"
            />
            <StatementUpload accountId={account.id} />
          </div>
          {data.files.length === 0 ? (
            <div className="rounded-lg border border-dashed p-6 text-sm">
              <p className="font-medium">{t.noStatement}</p>
              <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted-foreground">
                <li>{t.step1}</li>
                <li>{t.step2}</li>
                <li>{t.step3}</li>
              </ol>
            </div>
          ) : (
            <Result data={data} dict={dict} />
          )}
        </>
      )}
    </div>
  );
}

function Result({ data, dict }: { data: BankMatching; dict: Dict }) {
  const t = dict.bank;
  const open = data.onlyBank.length + data.similar.length + data.onlyBooks.length;
  const { balance, days } = data;
  return (
    <>
      <div className="space-y-3">
        <p className={cn("flex items-center gap-2 text-lg font-medium", open === 0 && "text-success")}>
          {open === 0 && <CheckCircle2 className="size-5 shrink-0" />}
          {open === 0 ? t.allMatched : fill(t.toCheck, { n: open })}
        </p>
        {balance ? (
          <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
            <Balance label={fill(t.bankBalance, { date: day(balance.day) })} amount={balance.bank} />
            <Balance label={fill(t.erpBalance, { date: day(balance.day) })} amount={balance.books} />
            <Balance
              label={t.difference}
              amount={balance.difference}
              className={balance.difference === 0 ? "text-success" : "text-destructive"}
              note={
                balance.difference === 0
                  ? t.balanceSame
                  : balance.before === 0
                    ? t.differenceHere
                    : fill(t.differenceBefore, { amount: formatIDR(balance.before) })
              }
            />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">{t.noBalance}</p>
        )}
        {(days.covered < days.all || data.unknown > 0) && (
          <p className="text-sm text-muted-foreground">
            {days.covered < days.all && fill(t.coverage, { n: days.covered, all: days.all })}{" "}
            {data.unknown > 0 && fill(t.unknown, { n: data.unknown })}
          </p>
        )}
      </div>

      <OpenItems data={data} />

      {data.matched.length > 0 && (
        <details className="group rounded-lg border">
          <summary className="cursor-pointer px-4 py-3 font-medium">
            {fill(t.matched, { n: data.matched.length })}
          </summary>
          <div className="border-t px-4 py-2">
            <Table cards>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.atBank}</TableHead>
                  <TableHead>{t.inErp}</TableHead>
                  <TableHead className="text-right">{dict.common.amount}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.matched.map((m) => {
                  const amount = m.lines.reduce((s, l) => s + l.amount, 0);
                  return (
                    <TableRow key={m.id ?? m.lines[0].id} className="[&_td]:align-top">
                      <TableCell className="whitespace-normal max-sm:col-span-2">
                        {m.lines.map((l) => (
                          <p key={l.id} className="wrap-anywhere">
                            <span className="text-xs text-muted-foreground">{day(l.date)}</span>{" "}
                            {l.description || t.noDescription}
                          </p>
                        ))}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {m.entries.map((e) => (
                          <p key={e.id}>
                            <span className="text-xs text-muted-foreground">{day(e.date)}</span>{" "}
                            <Link href={`/journal-entries/${e.id}`} className="hover:underline">
                              {e.memo || dict.journal.noMemo}
                            </Link>
                          </p>
                        ))}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatIDR(Math.abs(amount))}
                        <span className="block text-xs text-muted-foreground">
                          {amount > 0 ? t.moneyIn : t.moneyOut}
                        </span>
                      </TableCell>
                      <TableCell className="text-right max-sm:col-span-2 max-sm:text-left">
                        {m.id && (
                          <ConfirmButton
                            action={unpairBankAction.bind(null, m.id)}
                            label={t.unpair}
                            title={t.unpairTitle}
                            body={t.unpairBody}
                            done={t.unpaired}
                            size="xs"
                          />
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </details>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-medium">{t.files}</h2>
        <ul className="divide-y rounded-lg border text-sm">
          {data.files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere">{f.fileName}</p>
                <p className="text-xs text-muted-foreground">
                  {day(f.periodStart)} – {day(f.periodEnd)} · {fill(t.fileCount, { n: f.count })}
                </p>
              </div>
              <ConfirmDeleteButton
                action={deleteStatementAction.bind(null, f.id)}
                description={f.fileName}
                body={t.deleteFileBody}
                size="xs"
              />
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Balance({
  label,
  amount,
  note,
  className,
}: {
  label: string;
  amount: number;
  note?: string;
  className?: string;
}) {
  return (
    <div className="bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 text-lg font-semibold tabular-nums", className)}>
        {formatIDR(amount)}
      </dd>
      {note && <dd className="text-xs text-muted-foreground">{note}</dd>}
    </div>
  );
}
