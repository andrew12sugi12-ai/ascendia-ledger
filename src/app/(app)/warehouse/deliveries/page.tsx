import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CreateSuratJalan, SuratJalanActions } from "@/components/warehouse/delivery-actions";
import { ItemsButton } from "@/components/warehouse/items-button";
import { getDict } from "@/lib/i18n/server";
import { listPendingDeliveries, listSentDeliveries } from "@/server/services/warehouse.service";

export default async function DeliveriesPage() {
  const [dict, waiting, sent] = await Promise.all([
    getDict(),
    listPendingDeliveries(),
    listSentDeliveries(50),
  ]);
  const t = dict.warehouse;

  return (
    <div className="space-y-8">
      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.deliveriesTitle}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.deliveriesHelp}</p>
        </div>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>{t.date}</TableHead>
              <TableHead>{t.customer}</TableHead>
              <TableHead>{t.itemsTitle}</TableHead>
              <TableHead>{t.sjNumber}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {waiting.map((sale) => {
              const [note] = sale.deliveryNotes;
              const date = sale.date.toLocaleDateString("id-ID");
              const order = sale.reference || sale.id.slice(0, 8).toUpperCase();
              const customer = sale.customer.name;
              return (
                <TableRow key={sale.id}>
                  <TableCell className="max-sm:hidden">{date}</TableCell>
                  <TableCell className="whitespace-normal">
                    <p className="font-medium">{customer}</p>
                    <p className="text-xs text-muted-foreground">
                      <span className="sm:hidden">{date} · </span>
                      {order}
                    </p>
                  </TableCell>
                  <TableCell>
                    <ItemsButton
                      title={`${customer} · ${order}`}
                      items={sale.lines.map((l) => ({ ...l.product, qty: Number(l.quantity) }))}
                    />
                  </TableCell>
                  <TableCell className="max-sm:col-span-2">
                    {note ? (
                      <Badge variant="outline">{note.number}</Badge>
                    ) : (
                      <Badge variant="secondary">{t.pendingDelivery}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right max-sm:col-span-2 max-sm:text-left">
                    {note ? (
                      <SuratJalanActions note={{ id: note.id, number: note.number, delivered: false }} customer={customer} />
                    ) : (
                      <CreateSuratJalan saleId={sale.id} customer={customer} />
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
            {waiting.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  {t.noPendingDeliveries}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </section>

      {sent.length > 0 && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">{t.sentTitle}</h2>
            <p className="text-sm text-muted-foreground">{t.sentHelp}</p>
          </div>
          <Table cards>
            <TableHeader>
              <TableRow>
                <TableHead>{t.date}</TableHead>
                <TableHead>{t.customer}</TableHead>
                <TableHead>{t.sjNumber}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sent.map((note) => {
                const date = (note.deliveredAt ?? note.date).toLocaleDateString("id-ID");
                return (
                  <TableRow key={note.id}>
                    <TableCell className="max-sm:hidden">{date}</TableCell>
                    <TableCell className="whitespace-normal">
                      <p className="font-medium">{note.sale.customer.name}</p>
                      <p className="text-xs text-muted-foreground sm:hidden">{date}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{note.number}</Badge>
                    </TableCell>
                    <TableCell className="max-sm:col-span-2">
                      <SuratJalanActions
                        note={{ id: note.id, number: note.number, delivered: true }}
                        customer={note.sale.customer.name}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
