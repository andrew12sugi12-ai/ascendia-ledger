import { SearchBox } from "@/components/ui/search-box";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getDict } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";
import { listSalesmanStock } from "@/server/services/products.service";

export default async function SalesmanStockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, { q }] = await Promise.all([getDict(), searchParams]);
  const t = dict.catalog;
  const rows = await listSalesmanStock(q);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>
      <SearchBox placeholder={t.search} />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.purchases.product}</TableHead>
            <TableHead className="hidden sm:table-cell">{t.category}</TableHead>
            <TableHead className="text-right">{t.available}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="whitespace-normal">
                {p.name}
                <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
              </TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">
                {dict.categories[p.category]}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-medium tabular-nums",
                  p.available <= 0 && "text-destructive"
                )}
              >
                {p.available.toLocaleString("id-ID", { maximumFractionDigits: 3 })}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                {t.empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
