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
import { listStock } from "@/server/services/warehouse.service";

const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export default async function WarehouseStockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, { q }] = await Promise.all([getDict(), searchParams]);
  const t = dict.warehouse;
  const rows = await listStock(q);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.stockTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.stockHelp}</p>
      </div>
      <SearchBox placeholder={t.search} />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.item}</TableHead>
            <TableHead className="text-right">{t.onHand}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.reserved}</TableHead>
            <TableHead className="text-right">{t.available}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="whitespace-normal">
                {r.name}
                <span className="block font-mono text-xs text-muted-foreground">{r.sku}</span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {r.onHand === null ? "—" : qty(r.onHand)}
              </TableCell>
              <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                {r.reserved > 0 ? qty(r.reserved) : "—"}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right font-medium tabular-nums",
                  r.available <= 0 && "text-destructive"
                )}
              >
                {qty(r.available)}
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                {t.noStockFound}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
