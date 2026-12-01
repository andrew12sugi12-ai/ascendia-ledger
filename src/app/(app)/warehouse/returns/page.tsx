import { getDict } from "@/lib/i18n/server";
import { listReturnsForWarehouse } from "@/server/services/warehouse.service";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmReceipt } from "@/components/warehouse/confirm-receipt";
import { ItemsButton } from "@/components/warehouse/items-button";

// Retur diterima — the warehouse checks goods coming back from tokos against the
// credit note. Stock/accounting already posted when the return was recorded; a
// count mismatch is reported for admin review, not auto-applied.
export default async function WarehouseReturnsPage() {
  const dict = await getDict();
  const t = dict.warehouse;
  const returns = await listReturnsForWarehouse();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.returnsTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.returnsReceivingHelp}</p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.date}</TableHead>
            <TableHead>{t.notaRetur}</TableHead>
            <TableHead>{t.customer}</TableHead>
            <TableHead>{t.itemsTitle}</TableHead>
            <TableHead>{t.status}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {returns.map((r) => (
            <TableRow key={r.id} className="align-top">
              <TableCell>{r.date.toLocaleDateString("id-ID")}</TableCell>
              <TableCell className="text-muted-foreground">
                {r.number || r.id.slice(0, 8)}
              </TableCell>
              <TableCell>{r.customer.name}</TableCell>
              <TableCell>
                <ItemsButton
                  title={`${t.itemsTitle}${r.number ? ` · ${r.number}` : ""}`}
                  buttonLabel={t.itemsCount.replace("{n}", String(r.lines.length))}
                  qtyLabel={t.qty}
                  actualLabel={t.arrived}
                  items={r.lines.map((l) => ({
                    sku: l.product.sku,
                    name: l.product.name,
                    qty: Number(l.quantity),
                    actual: l.receivedQty === null ? null : Number(l.receivedQty),
                  }))}
                />
              </TableCell>
              <TableCell>
                {r.receivedAt ? (
                  <div className="space-y-1">
                    <Badge variant="outline">
                      {t.returnReceivedOn.replace("{date}", r.receivedAt.toLocaleDateString("id-ID"))}
                    </Badge>
                    {r.receiptDiscrepancy && (
                      <Badge variant="destructive" className="block w-fit">
                        {t.discrepancy}
                      </Badge>
                    )}
                    {r.receiptNote && (
                      <p className="max-w-48 text-[11px] text-muted-foreground">{r.receiptNote}</p>
                    )}
                  </div>
                ) : (
                  <Badge variant="secondary">{t.notReceived}</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                {!r.receivedAt && (
                  <ConfirmReceipt
                    id={r.id}
                    kind="return"
                    lines={r.lines.map((l) => ({
                      id: l.id,
                      sku: l.product.sku,
                      name: l.product.name,
                      ordered: Number(l.quantity),
                    }))}
                    labels={{
                      confirm: t.confirmReturn,
                      help: t.returnsReceivingHelp,
                      item: t.item,
                      ordered: t.qty,
                      counted: t.arrived,
                      note: t.receiptNote,
                      notePlaceholder: t.reportNotePlaceholder,
                      submit: t.markReceived,
                      discrepancyWarn: t.discrepancyWarn,
                    }}
                  />
                )}
              </TableCell>
            </TableRow>
          ))}
          {returns.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground">
                {t.nothingReturns}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
