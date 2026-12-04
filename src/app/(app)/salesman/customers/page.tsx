import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getSalesmanForUser } from "@/server/services/salesmen.service";
import { listSalesmanTokoAr } from "@/server/services/balances.service";
import { formatIDR } from "@/lib/currency";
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

export default async function SalesmanCustomersPage() {
  const session = await auth();
  const user = session?.user;
  if (!user) redirect("/login");

  const dict = await getDict();
  const t = dict.myToko;

  const salesman = await getSalesmanForUser(user.id);

  if (!salesman) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.notLinked}
        </p>
      </div>
    );
  }

  const rows = await listSalesmanTokoAr(salesman.id);
  const totalReceivable = rows.reduce((s, r) => s + r.receivable, 0);
  const totalPastDue = rows.reduce((s, r) => s + r.pastDue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <LinkButton href="/salesman/customers/new">{t.add}</LinkButton>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {t.noToko}
        </p>
      ) : (
        <div className="rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{dict.common.name}</TableHead>
                <TableHead className="text-right">{t.outstanding}</TableHead>
                <TableHead className="text-right">{t.pastDue}</TableHead>
                <TableHead className="text-right">{dict.common.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Link
                      href={`/salesman/customers/${r.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {r.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.receivable > 0 ? formatIDR(r.receivable) : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.pastDue > 0 ? (
                      <span className="text-red-600 dark:text-red-400">{formatIDR(r.pastDue)}</span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <LinkButton href={`/salesman/customers/${r.id}`} variant="ghost" size="sm">
                      {t.viewCard}
                    </LinkButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>{dict.common.total}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalReceivable)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalPastDue)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </div>
  );
}
