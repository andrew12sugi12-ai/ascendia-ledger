import { AdjustStockDialog } from "@/components/products/adjust-stock-dialog";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import { SearchBox } from "@/components/ui/search-box";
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
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { stockValue, totalValue } from "@/lib/inventory-value";
import { listProducts } from "@/server/services/products.service";

const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, products, { q = "" }] = await Promise.all([getDict(), listProducts(), searchParams]);
  const t = dict.products;
  const rows = products.map((p) => ({ ...p, stock: stockValue(p) }));
  const words = q.toLowerCase().split(/\s+/);
  const found = rows.filter((p) =>
    words.every((w) => `${p.sku} ${p.name}`.toLowerCase().includes(w))
  );

  // Anything with a parts list is a bike, whatever category it was given.
  const isBike = (p: Row) => p.components.length > 0 || p.category === "BICYCLE";
  const groups = [
    { label: dict.categories.BICYCLE, has: isBike },
    ...(["COMPONENT", "PACKAGING", "SPAREPART"] as const).map((category) => ({
      label: dict.categories[category],
      has: (p: Row) => !isBike(p) && p.category === category,
    })),
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <div className="flex flex-wrap gap-2">
          <LinkButton href="/reports/inventory/sparepart" variant="outline">
            {dict.reports.downloadPdf}
          </LinkButton>
          <LinkButton href="/products/new">{t.newProduct}</LinkButton>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border lg:grid-cols-5">
        {groups.map(({ label, has }) => {
          const group = rows.filter(has);
          return (
            <Worth
              key={label}
              label={label}
              value={totalValue(group)}
              note={fill(t.categoryCount, { n: group.length })}
            />
          );
        })}
        <Worth
          label={dict.common.total}
          value={totalValue(rows)}
          note={fill(t.categoryCount, { n: rows.length })}
          className="col-span-2 lg:col-span-1"
        />
      </dl>

      <SearchBox placeholder={t.searchHint} />

      {groups.map(({ label, has }) => {
        const group = found.filter(has);
        return group.length > 0 && <Group key={label} title={label} rows={group} dict={dict} />;
      })}
      {found.length === 0 && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          {rows.length === 0 ? t.noProducts : dict.list.nothing}
        </p>
      )}
    </div>
  );
}

type Row = Awaited<ReturnType<typeof listProducts>>[number] & {
  stock: ReturnType<typeof stockValue>;
};

function Worth({
  label,
  value,
  note,
  className,
}: {
  label: string;
  value: number;
  note: string;
  className?: string;
}) {
  return (
    <div className={`bg-card p-4 ${className ?? ""}`}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-semibold tabular-nums sm:text-lg">{formatIDR(value)}</dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
    </div>
  );
}

function Group({ title, rows, dict }: { title: string; rows: Row[]; dict: Dict }) {
  const t = dict.products;
  // Units of a CKD bike are not in stock; they would count its parts twice.
  const units = rows.reduce((sum, p) => sum + (p.stock.ckd ? 0 : p.stock.quantity), 0);
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-medium">{title}</h2>
      <Table cards>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right lg:table-cell">{t.listPriceShort}</TableHead>
            <TableHead className="text-right">{t.unitCost}</TableHead>
            <TableHead className="text-right">{t.stockValue}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const { ckd, quantity, unitCost, value } = p.stock;
            const reserved = Number(p.reservedQty);
            return (
              <TableRow key={p.id}>
                <TableCell className="whitespace-normal">
                  <span className="font-medium">{p.name}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="font-mono">{p.sku}</span>
                    {p.components.length > 0 && (
                      <Badge variant="outline">
                        {ckd ? t.bikeTypeCkd : t.bikeTypeAssembled}
                      </Badge>
                    )}
                    {!p.isActive && <Badge variant="secondary">{dict.common.inactive}</Badge>}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {ckd ? fill(t.canBuild, { n: qty(quantity) }) : qty(quantity)}
                  {reserved > 0 && (
                    <span className="block text-xs text-muted-foreground">
                      {fill(t.reservedNote, { n: qty(reserved) })}
                    </span>
                  )}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">
                  {Number(p.unitPrice) > 0 ? formatIDR(p.unitPrice) : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums max-sm:text-left">
                  <span className="text-xs text-muted-foreground sm:hidden">{t.unitCost} </span>
                  {formatIDR(unitCost)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {ckd ? "—" : formatIDR(value)}
                </TableCell>
                <TableCell className="text-right max-sm:col-span-2 max-sm:-ml-3 max-sm:text-left">
                  <LinkButton href={`/products/${p.id}/edit`} variant="ghost" size="sm">
                    {dict.common.edit}
                  </LinkButton>
                  {!ckd && (
                    <AdjustStockDialog
                      product={{ id: p.id, label: `${p.sku} — ${p.name}`, quantity }}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>{dict.common.total}</TableCell>
            <TableCell className="text-right tabular-nums">{units > 0 && qty(units)}</TableCell>
            <TableCell className="hidden lg:table-cell" />
            <TableCell className="max-sm:hidden" />
            <TableCell className="text-right tabular-nums max-sm:col-span-2">
              {formatIDR(totalValue(rows))}
            </TableCell>
            <TableCell className="max-sm:hidden" />
          </TableRow>
        </TableFooter>
      </Table>
    </section>
  );
}
