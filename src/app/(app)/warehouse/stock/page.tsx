import { getDict } from "@/lib/i18n/server";
import { listStock } from "@/server/services/warehouse.service";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { StockSearch } from "@/components/warehouse/stock-search";

function fmtQty(n: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
}

export default async function WarehouseStockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const dict = await getDict();
  const t = dict.warehouse;
  const { q } = await searchParams;
  const rows = await listStock(q);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.stockTitle}</h1>
        <p className="text-sm text-muted-foreground">{t.stockHelp}</p>
      </div>

      <StockSearch placeholder={t.search} defaultValue={q ?? ""} />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.sku}</TableHead>
            <TableHead>{t.name}</TableHead>
            <TableHead className="text-right">{t.onHand}</TableHead>
            <TableHead className="text-right">{t.reserved}</TableHead>
            <TableHead className="text-right">{t.available}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-mono text-xs">{r.sku}</TableCell>
              <TableCell>{r.name}</TableCell>
              <TableCell className="text-right">{fmtQty(r.onHand)}</TableCell>
              <TableCell className="text-right text-muted-foreground">
                {r.reserved > 0 ? fmtQty(r.reserved) : "—"}
              </TableCell>
              <TableCell className="text-right">
                <Badge variant={r.available <= 0 ? "destructive" : "outline"}>
                  {fmtQty(r.available)}
                </Badge>
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground">
                —
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
