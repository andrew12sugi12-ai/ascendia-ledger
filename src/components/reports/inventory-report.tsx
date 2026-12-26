import { PrintButton } from "@/components/reports/print-button";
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
import { getDict, getLocale } from "@/lib/i18n/server";
import { stockValue, totalValue } from "@/lib/inventory-value";
import type { listProducts } from "@/server/services/products.service";

const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

/**
 * What the stock is worth, for the Bicycle and the Sparepart report. An assembled
 * bike's cost already includes the wages for putting it together. CKD bikes have
 * no stock of their own, so they are listed apart as "how many can be built".
 */
export async function InventoryReport({
  title,
  products,
}: {
  title: string;
  products: Awaited<ReturnType<typeof listProducts>>;
}) {
  const [dict, locale] = await Promise.all([getDict(), getLocale()]);
  const t = dict.products;
  const rows = products.map((p) => ({ ...p, stock: stockValue(p) }));
  const inStock = rows.filter((p) => !p.stock.ckd);
  const ckdBikes = rows.filter((p) => p.stock.ckd);
  const today = new Date().toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", {
    dateStyle: "long",
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {dict.reports.companyName} · {dict.reports.asOf} {today}
          </p>
        </div>
        <PrintButton />
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="hidden sm:table-cell">{dict.reports.invCategory}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.unitCost}</TableHead>
            <TableHead className="text-right">{t.stockValue}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {inStock.map((p) => (
            <TableRow key={p.id}>
              <TableCell className="whitespace-normal">
                {p.name}
                <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
              </TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">
                {dict.categories[p.category]}
              </TableCell>
              <TableCell className="text-right tabular-nums">{qty(p.stock.quantity)}</TableCell>
              <TableCell className="hidden text-right tabular-nums sm:table-cell">
                {formatIDR(p.stock.unitCost)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{formatIDR(p.stock.value)}</TableCell>
            </TableRow>
          ))}
          {inStock.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                {t.noProducts}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {inStock.length > 0 && (
          <TableFooter>
            <TableRow>
              <TableCell>{dict.common.total}</TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="text-right tabular-nums">
                {qty(inStock.reduce((sum, p) => sum + p.stock.quantity, 0))}
              </TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="text-right tabular-nums">
                {formatIDR(totalValue(inStock))}
              </TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>

      {inStock.some((p) => p.assembled) && (
        <p className="text-xs text-muted-foreground">{dict.reports.invAssembledNote}</p>
      )}

      {ckdBikes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{dict.reports.invCkdBikes}</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{dict.common.name}</TableHead>
                <TableHead className="text-right first-letter:uppercase">{t.buildable}</TableHead>
                <TableHead className="text-right">{t.unitCost}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ckdBikes.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-normal">
                    {p.name}
                    <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{qty(p.stock.quantity)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatIDR(p.stock.unitCost)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
