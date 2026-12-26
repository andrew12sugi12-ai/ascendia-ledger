import Link from "next/link";
import type { ReactNode } from "react";
import { OpenStatus } from "@/components/open-status";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR, type Money } from "@/lib/currency";
import { getDict } from "@/lib/i18n/server";
import type { OpenDocument } from "@/server/services/balances.service";

// What a customer's page and a supplier's page have in common.

const day = (date: Date) => date.toLocaleDateString("id-ID");

function EmptyRow({ children }: { children: ReactNode }) {
  return (
    <TableRow>
      <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
        {children}
      </TableCell>
    </TableRow>
  );
}

/** Everything that was ever bought, one row per product. */
export async function ProductHistory({
  title,
  rows,
}: {
  title: string;
  rows: { id: string; sku: string; name: string; quantity: number; amount: number }[];
}) {
  const dict = await getDict();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="text-right">{dict.contacts.totalQty}</TableHead>
            <TableHead className="text-right">{dict.contacts.totalValue}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="whitespace-normal">
                {p.name}
                <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {p.quantity.toLocaleString("id-ID")}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(p.amount)}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <EmptyRow>{dict.contacts.noPurchasesYet}</EmptyRow>}
        </TableBody>
      </Table>
    </section>
  );
}

/** The invoices or bills, with what is still open on each. */
export async function DocumentHistory({
  title,
  empty,
  rows,
}: {
  title: string;
  empty: string;
  rows: {
    id: string;
    href: string;
    date: Date;
    due: Date | null;
    reference: string | null;
    account: string;
    total: number;
    open: OpenDocument | null;
    /** Replaces the paid status, for an order that is no invoice (yet). */
    status?: ReactNode;
    action?: ReactNode;
  }[];
}) {
  const dict = await getDict();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{dict.contacts.billedTo}</TableHead>
            <TableHead>{dict.sales.paymentStatus}</TableHead>
            <TableHead className="text-right">{dict.common.total}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <Link href={r.href} className="font-medium underline-offset-2 hover:underline">
                  {day(r.date)}
                </Link>
                {r.reference && (
                  <span className="block text-xs text-muted-foreground">{r.reference}</span>
                )}
              </TableCell>
              <TableCell className="whitespace-normal text-muted-foreground max-sm:hidden">
                {r.account}
              </TableCell>
              <TableCell className="whitespace-normal max-sm:order-1">
                {r.status ?? <OpenStatus open={r.open} total={r.total} dict={dict} />}
                {r.open && r.due && (
                  <span className="block text-xs text-muted-foreground">
                    {dict.contacts.dueColumn}: {day(r.due)}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(r.total)}</TableCell>
              <TableCell className="text-right max-sm:order-2">{r.action}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <EmptyRow>{empty}</EmptyRow>}
        </TableBody>
      </Table>
    </section>
  );
}

/** The payments that came in or went out. */
export async function PaymentHistory({
  title,
  accountLabel,
  rows,
}: {
  title: string;
  accountLabel: string;
  rows: {
    id: string;
    date: Date;
    reference: string | null;
    amount: Money;
    account: { code: string; name: string };
    status?: ReactNode;
    action?: ReactNode;
  }[];
}) {
  const dict = await getDict();
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead className="hidden sm:table-cell">{accountLabel}</TableHead>
            <TableHead className="text-right">{dict.common.amount}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="whitespace-normal">
                {day(p.date)}
                {p.reference && (
                  <span className="block text-xs text-muted-foreground">{p.reference}</span>
                )}
                {p.status}
              </TableCell>
              <TableCell className="hidden whitespace-normal text-muted-foreground sm:table-cell">
                {p.account.code} — {p.account.name}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(p.amount)}</TableCell>
              <TableCell className="text-right">{p.action}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <EmptyRow>{dict.contacts.noPaymentsYet}</EmptyRow>}
        </TableBody>
      </Table>
    </section>
  );
}
