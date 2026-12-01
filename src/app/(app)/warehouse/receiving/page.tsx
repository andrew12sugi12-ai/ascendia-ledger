import { getDict } from "@/lib/i18n/server";
import { listReceiving } from "@/server/services/warehouse.service";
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

export default async function ReceivingPage() {
  const dict = await getDict();
  const t = dict.warehouse;
  const purchases = await listReceiving();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.receivingTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.receivingHelp}</p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.date}</TableHead>
            <TableHead>{t.supplier}</TableHead>
            <TableHead>{t.item}</TableHead>
            <TableHead>{t.status}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {purchases.map((p) => (
            <TableRow key={p.id} className="align-top">
              <TableCell>{p.date.toLocaleDateString("id-ID")}</TableCell>
              <TableCell>{p.supplier.name}</TableCell>
              <TableCell>
                <ItemsButton
                  title={`${t.itemsTitle}${p.reference ? ` · ${p.reference}` : ""}`}
                  buttonLabel={t.itemsCount.replace("{n}", String(p.lines.length))}
                  qtyLabel={t.ordered}
                  actualLabel={t.arrived}
                  items={p.lines.map((l) => ({
                    sku: l.product.sku,
                    name: l.product.name,
                    qty: Number(l.quantity),
                    actual: l.receivedQty === null ? null : Number(l.receivedQty),
                  }))}
                />
              </TableCell>
              <TableCell>
                {p.receivedAt ? (
                  <div className="space-y-1">
                    <Badge variant="outline">
                      {t.receivedOn.replace("{date}", p.receivedAt.toLocaleDateString("id-ID"))}
                    </Badge>
                    {p.receiptDiscrepancy && (
                      <Badge variant="destructive" className="block w-fit">
                        {t.discrepancy}
                      </Badge>
                    )}
                    {p.receiptNote && (
                      <p className="max-w-48 text-[11px] text-muted-foreground">{p.receiptNote}</p>
                    )}
                  </div>
                ) : (
                  <Badge variant="secondary">{t.notReceived}</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                {!p.receivedAt && (
                  <ConfirmReceipt
                    id={p.id}
                    lines={p.lines.map((l) => ({
                      id: l.id,
                      sku: l.product.sku,
                      name: l.product.name,
                      ordered: Number(l.quantity),
                    }))}
                    labels={{
                      confirm: t.confirmReceipt,
                      help: t.checkArrival,
                      item: t.item,
                      ordered: t.ordered,
                      counted: t.counted,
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
          {purchases.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground">
                {t.nothingToReceive}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
