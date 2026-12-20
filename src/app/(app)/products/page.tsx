import { listProducts } from "@/server/services/products.service";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import { AdjustStockDialog } from "@/components/products/adjust-stock-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function ProductsPage() {
  const dict = await getDict();
  const t = dict.products;
  const products = await listProducts();

  type Row = (typeof products)[number];

  // A product with a bill of materials is a bike (CKD or assembled).
  const isBike = (p: Row) => p.components.length > 0 || p.category === "BICYCLE";
  const nonBike = products.filter((p) => !isBike(p));

  const bikes = products.filter(isBike);
  const components = nonBike.filter((p) => p.category === "COMPONENT");
  const packaging = nonBike.filter((p) => p.category === "PACKAGING");
  // Everything left (SPAREPART, or legacy items not yet re-categorized).
  const spareparts = nonBike.filter((p) => p.category !== "COMPONENT" && p.category !== "PACKAGING");

  const value = (list: Row[]) =>
    list.reduce((s, p) => s + Number(p.quantityOnHand) * Number(p.unitCost), 0);
  const units = (list: Row[]) => list.reduce((s, p) => s + Number(p.quantityOnHand), 0);

  // CKD bikes carry no stock; assembled bikes do. Bike-section value = the
  // assembled bikes' own finished stock.
  const bikesValue = value(bikes);
  const componentsValue = value(components);
  const packagingValue = value(packaging);
  const sparepartsValue = value(spareparts);
  const totalStockValue = bikesValue + componentsValue + packagingValue + sparepartsValue;

  // For CKD bikes: per-unit build cost (sum of parts) and how many are buildable.
  const bikeUnitCost = (p: Row) =>
    p.components.reduce((s, c) => s + Number(c.quantity) * Number(c.component.unitCost), 0);
  const bikeBuildable = (p: Row) =>
    p.components.length
      ? Math.floor(
          Math.min(
            ...p.components.map((c) =>
              Number(c.quantity) > 0 ? Number(c.component.quantityOnHand) / Number(c.quantity) : 0
            )
          )
        )
      : 0;

  const bikeLabel = (p: Row) => (p.assembled ? t.bikeTypeAssembled : t.bikeTypeCkd);

  function FlatSection({ title, rows, total }: { title: string; rows: Row[]; total: number }) {
    if (rows.length === 0) return null;
    return (
      <section className="space-y-3">
        <h2 className="text-lg font-medium">{title}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.sku}</TableHead>
              <TableHead>{dict.common.name}</TableHead>
              <TableHead className="text-right">{dict.common.quantity}</TableHead>
              <TableHead className="text-right">{t.unitCost}</TableHead>
              <TableHead className="text-right">{t.stockValue}</TableHead>
              <TableHead>{dict.common.status}</TableHead>
              <TableHead className="text-right">{dict.common.actions}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => {
              const qty = Number(p.quantityOnHand);
              const cost = Number(p.unitCost);
              return (
                <TableRow key={p.id}>
                  <TableCell className="font-mono">{p.sku}</TableCell>
                  <TableCell>{p.name}</TableCell>
                  <TableCell className="text-right">{qty}</TableCell>
                  <TableCell className="text-right">{formatIDR(cost)}</TableCell>
                  <TableCell className="text-right">{formatIDR(qty * cost)}</TableCell>
                  <TableCell>
                    <Badge variant={p.isActive ? "default" : "secondary"}>
                      {p.isActive ? dict.common.active : dict.common.inactive}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <AdjustStockDialog
                      productId={p.id}
                      productLabel={`${p.sku} — ${p.name}`}
                      currentQuantity={qty}
                    />
                    <LinkButton href={`/products/${p.id}/edit`} variant="ghost" size="sm">
                      {dict.common.edit}
                    </LinkButton>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2}>{dict.common.total}</TableCell>
              <TableCell className="text-right">{units(rows)}</TableCell>
              <TableCell />
              <TableCell className="text-right">{formatIDR(total)}</TableCell>
              <TableCell colSpan={2} />
            </TableRow>
          </TableFooter>
        </Table>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <div className="flex gap-2">
          <LinkButton href="/reports/inventory/sparepart" variant="outline">
            {dict.reports.downloadPdf}
          </LinkButton>
          <LinkButton href="/products/new">{t.newProduct}</LinkButton>
        </div>
      </div>

      {/* Summary by category */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: t.bicycle, val: bikesValue, n: bikes.length },
          { label: t.categoryComponent, val: componentsValue, n: components.length },
          { label: t.categoryPackaging, val: packagingValue, n: packaging.length },
          { label: t.sparepart, val: sparepartsValue, n: spareparts.length },
        ].map((c) => (
          <div key={c.label} className="rounded-lg border bg-card p-4">
            <p className="text-sm font-medium text-muted-foreground">{c.label}</p>
            <p className="mt-1 text-xl font-semibold">{formatIDR(c.val)}</p>
            <p className="text-xs text-muted-foreground">{c.n} SKU</p>
          </div>
        ))}
        <div className="rounded-lg border bg-primary/5 p-4">
          <p className="text-sm font-medium text-muted-foreground">{dict.common.total}</p>
          <p className="mt-1 text-xl font-semibold">{formatIDR(totalStockValue)}</p>
        </div>
      </div>

      {/* Bicycles: each bike with its buildable count and per-unit cost */}
      {bikes.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{t.bicycle}</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.sku}</TableHead>
                <TableHead>{dict.common.name}</TableHead>
                <TableHead className="text-right">{dict.common.quantity}</TableHead>
                <TableHead className="text-right">{t.unitCost}</TableHead>
                <TableHead className="text-right">{t.stockValue}</TableHead>
                <TableHead>{dict.common.status}</TableHead>
                <TableHead className="text-right">{dict.common.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bikes.map((bike) => {
                const qty = Number(bike.quantityOnHand);
                const cost = bike.assembled ? Number(bike.unitCost) : bikeUnitCost(bike);
                return (
                  <TableRow key={bike.id}>
                    <TableCell className="font-mono">{bike.sku}</TableCell>
                    <TableCell>
                      {bike.name}
                      <Badge variant="outline" className="ml-2 align-middle">
                        {bikeLabel(bike)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {bike.assembled ? (
                        qty
                      ) : (
                        <>
                          {bikeBuildable(bike)}
                          <span className="ml-1 text-xs text-muted-foreground">{t.buildable}</span>
                        </>
                      )}
                    </TableCell>
                    <TableCell className="text-right">{formatIDR(cost)}</TableCell>
                    <TableCell className="text-right">
                      {bike.assembled ? formatIDR(qty * cost) : "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant={bike.isActive ? "default" : "secondary"}>
                        {bike.isActive ? dict.common.active : dict.common.inactive}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <LinkButton href={`/products/${bike.id}/edit`} variant="ghost" size="sm">
                        {dict.common.edit}
                      </LinkButton>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      )}

      <FlatSection title={t.categoryComponent} rows={components} total={componentsValue} />
      <FlatSection title={t.categoryPackaging} rows={packaging} total={packagingValue} />
      <FlatSection title={t.sparepart} rows={spareparts} total={sparepartsValue} />

      {products.length === 0 && (
        <p className="text-center text-muted-foreground">{t.noProducts}</p>
      )}
    </div>
  );
}
