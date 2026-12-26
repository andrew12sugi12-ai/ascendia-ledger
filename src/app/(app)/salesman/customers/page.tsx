import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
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
import { getDict } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { listCustomerArSummary } from "@/server/services/balances.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

export default async function SalesmanCustomersPage() {
  const user = (await auth())?.user;
  if (!user) redirect("/login");

  const dict = await getDict();
  const t = dict.myToko;
  // A salesman's record is made the first time they add a toko, so before that
  // there is nothing to list yet.
  const salesman = await getSalesmanForUser(user.id);
  const rows = salesman ? await listCustomerArSummary({ salesmanId: salesman.id }) : [];
  const total = (key: "receivable" | "pastDue") => rows.reduce((sum, r) => sum + r[key], 0);
  const money = (amount: number) => (amount > 0 ? formatIDR(amount) : "—");

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.common.name}</TableHead>
              <TableHead className="text-right">{t.outstanding}</TableHead>
              <TableHead className="text-right">{t.pastDue}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-normal">
                  <Link
                    href={`/salesman/customers/${r.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {r.name}
                  </Link>
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums",
                    r.receivable <= 0 && "text-muted-foreground"
                  )}
                >
                  {money(r.receivable)}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums",
                    r.pastDue > 0 ? "text-destructive" : "text-muted-foreground"
                  )}
                >
                  {money(r.pastDue)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow className="[&_td]:tabular-nums">
              <TableCell>{dict.common.total}</TableCell>
              <TableCell className="text-right">{formatIDR(total("receivable"))}</TableCell>
              <TableCell className="text-right">{formatIDR(total("pastDue"))}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      )}
    </div>
  );
}
