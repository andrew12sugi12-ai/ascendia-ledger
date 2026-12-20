import { formatIDR } from "@/lib/currency";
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

type ReportProduct = {
  id: string;
  sku: string;
  name: string;
  category?: string;
  assembled?: boolean;
  quantityOnHand: unknown;
  unitCost: unknown;
  components: { quantity: unknown; component: { quantityOnHand: unknown; unitCost: unknown } }[];
};

type Dict = {
  reports: {
    companyName: string;
    asOf: string;
    invCategory: string;
    invCkdBikes: string;
    invAssembledNote: string;
  };
  products: {
    sku: string;
    unitCost: string;
    stockValue: string;
    noProducts: string;
    buildable: string;
    sparepart: string;
    categoryComponent: string;
    bicycle: string;
    categoryPackaging: string;
  };
  common: { name: string; quantity: string; total: string };
};

// A CKD bike has a bill of materials but holds no stock of its own (its parts
// come out of stock at sale). An assembled bike DOES hold finished stock.
function isCkdBike(p: ReportProduct): boolean {
  return p.components.length > 0 && !p.assembled;
}

/**
 * A single inventory valuation report (used for both the Bicycle and the
 * Sparepart report). Stock-carrying items — spare parts, components, packaging
 * and assembled bikes — are valued at quantity x unit cost (an assembled bike's
 * unit cost already includes its assembly labor). CKD bikes carry no stock, so
 * they are listed separately as "how many can be built from parts on hand".
 */
export function InventoryReport({
  title,
  products,
  dict,
}: {
  title: string;
  products: ReportProduct[];
  dict: Dict;
}) {
  const catLabel = (category?: string) => {
    switch (category) {
      case "COMPONENT":
        return dict.products.categoryComponent;
      case "PACKAGING":
        return dict.products.categoryPackaging;
      case "BICYCLE":
        return dict.products.bicycle;
      default:
        return dict.products.sparepart;
    }
  };

  const stockItems = products.filter((p) => !isCkdBike(p));
  const ckdBikes = products.filter(isCkdBike);
  const hasAssembled = stockItems.some((p) => p.assembled);

  const stockRows = stockItems.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    category: catLabel(p.category),
    quantity: Number(p.quantityOnHand),
    unitCost: Number(p.unitCost),
    stockValue: Number(p.quantityOnHand) * Number(p.unitCost),
  }));
  const totalUnits = stockRows.reduce((s, r) => s + r.quantity, 0);
  const totalValue = stockRows.reduce((s, r) => s + r.stockValue, 0);

  const ckdRows = ckdBikes.map((p) => {
    const unitCost = p.components.reduce(
      (s, c) => s + Number(c.quantity) * Number(c.component.unitCost),
      0
    );
    const buildable = p.components.length
      ? Math.floor(
          Math.min(
            ...p.components.map((c) =>
              Number(c.quantity) > 0
                ? Number(c.component.quantityOnHand) / Number(c.quantity)
                : 0
            )
          )
        )
      : 0;
    return { id: p.id, sku: p.sku, name: p.name, unitCost, buildable };
  });

  const today = new Date().toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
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
            <TableHead>{dict.products.sku}</TableHead>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead>{dict.reports.invCategory}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="text-right">{dict.products.unitCost}</TableHead>
            <TableHead className="text-right">{dict.products.stockValue}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {stockRows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-mono">{r.sku}</TableCell>
              <TableCell>{r.name}</TableCell>
              <TableCell className="text-muted-foreground">{r.category}</TableCell>
              <TableCell className="text-right">{r.quantity}</TableCell>
              <TableCell className="text-right">{formatIDR(r.unitCost)}</TableCell>
              <TableCell className="text-right">{formatIDR(r.stockValue)}</TableCell>
            </TableRow>
          ))}
          {stockRows.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground">
                {dict.products.noProducts}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {stockRows.length > 0 && (
          <TableFooter>
            <TableRow>
              <TableCell colSpan={3}>{dict.common.total}</TableCell>
              <TableCell className="text-right">{totalUnits}</TableCell>
              <TableCell />
              <TableCell className="text-right">{formatIDR(totalValue)}</TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>

      {hasAssembled && (
        <p className="text-xs text-muted-foreground">{dict.reports.invAssembledNote}</p>
      )}

      {ckdRows.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{dict.reports.invCkdBikes}</h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{dict.products.sku}</TableHead>
                <TableHead>{dict.common.name}</TableHead>
                <TableHead className="text-right">{dict.products.buildable}</TableHead>
                <TableHead className="text-right">{dict.products.unitCost}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ckdRows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-mono">{r.sku}</TableCell>
                  <TableCell>{r.name}</TableCell>
                  <TableCell className="text-right">{r.buildable}</TableCell>
                  <TableCell className="text-right">{formatIDR(r.unitCost)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
