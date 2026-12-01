import { getDict } from "@/lib/i18n/server";
import { listPendingDeliveries } from "@/server/services/warehouse.service";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeliveryActions } from "@/components/warehouse/delivery-actions";
import { ItemsButton } from "@/components/warehouse/items-button";

export default async function DeliveriesPage() {
  const dict = await getDict();
  const t = dict.warehouse;
  const sales = await listPendingDeliveries();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.deliveriesTitle}</h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t.deliveriesHelp}</p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.date}</TableHead>
            <TableHead>{t.customer}</TableHead>
            <TableHead>{t.item}</TableHead>
            <TableHead>{t.sjNumber}</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sales.map((s) => {
            const draft = s.deliveryNotes[0];
            return (
              <TableRow key={s.id} className="align-top">
                <TableCell>
                  {s.date.toLocaleDateString("id-ID")}
                  <span className="block text-[11px] text-muted-foreground">
                    {s.reference || s.id.slice(0, 8)}
                  </span>
                </TableCell>
                <TableCell>{s.customer.name}</TableCell>
                <TableCell>
                  <ItemsButton
                    title={`${t.itemsTitle}${s.reference ? ` · ${s.reference}` : ""}`}
                    buttonLabel={t.itemsCount.replace("{n}", String(s.lines.length))}
                    qtyLabel={t.qty}
                    items={s.lines.map((l) => ({
                      sku: l.product.sku,
                      name: l.product.name,
                      qty: Number(l.quantity),
                    }))}
                  />
                </TableCell>
                <TableCell>
                  {draft ? (
                    <Badge variant="outline">{draft.number}</Badge>
                  ) : (
                    <Badge variant="secondary">{t.pendingDelivery}</Badge>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <DeliveryActions
                    saleId={s.id}
                    draftNote={draft ? { id: draft.id, number: draft.number } : null}
                    labels={{
                      create: t.createSuratJalan,
                      driver: t.driver,
                      vehicle: t.plateNo,
                      notes: t.notes,
                      submit: t.create,
                      print: t.print,
                      markDelivered: t.markDelivered,
                      title: t.suratJalan,
                    }}
                  />
                </TableCell>
              </TableRow>
            );
          })}
          {sales.length === 0 && (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground">
                {t.noPendingDeliveries}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
