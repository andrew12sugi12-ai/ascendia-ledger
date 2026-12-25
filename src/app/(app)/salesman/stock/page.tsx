import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listSalesmanStock } from "@/server/services/products.service";
import { formatIDR } from "@/lib/currency";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function SalesmanStockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const dict = await getDict();
  const t = dict.catalog;
  const { q } = await searchParams;
  const rows = await listSalesmanStock(q);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <form className="flex max-w-sm gap-2">
        <input
          name="q"
          defaultValue={q ?? ""}
          placeholder={t.search}
          className="w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground"
        />
      </form>

      <div className="rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.products.sku}</TableHead>
              <TableHead>{dict.purchases.product}</TableHead>
              <TableHead>{t.category}</TableHead>
              <TableHead className="text-right">{t.available}</TableHead>
              <TableHead className="text-right">{t.price}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-mono">{p.sku}</TableCell>
                <TableCell>{p.name}</TableCell>
                <TableCell className="text-muted-foreground">{p.category}</TableCell>
                <TableCell
                  className={`text-right tabular-nums ${
                    p.available <= 0 ? "text-destructive" : ""
                  }`}
                >
                  {p.available.toLocaleString("id-ID")}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatIDR(p.unitPrice)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="text-center text-muted-foreground">
                  {t.empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
