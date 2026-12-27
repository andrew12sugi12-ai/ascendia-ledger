import type { ReactNode } from "react";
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
import { fill } from "@/lib/i18n/fill";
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
              <TableHead>{t.suratJalan}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {waiting.map((sale) => {
              const date = sale.date.toLocaleDateString("id-ID");
              const order = sale.reference || sale.id.slice(0, 8).toUpperCase();
              const { customer } = sale;
              const underway = sale.notes.filter((n) => n.status === "DRAFT");
              const arrived = sale.notes.filter((n) => n.status === "DELIVERED");
              const left = sale.goods.filter((g) => g.left > 0);
              const inParts = sale.notes.length > 1 || (sale.notes.length > 0 && left.length > 0);
              const units = (of: "quantity" | "delivered" | "left") =>
                sale.goods.reduce((sum, g) => sum + g[of], 0).toLocaleString("id-ID");
              return (
                <TableRow key={sale.id} className="[&_td]:align-top">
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
                      items={sale.goods
                        .filter((g) => g.quantity > g.delivered)
                        .map((g) => ({ sku: g.sku, name: g.name, qty: g.quantity - g.delivered }))}
                    />
                  </TableCell>
                  <TableCell className="whitespace-normal max-sm:col-span-2">
                    <div className="space-y-2">
                      {arrived.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          {fill(t.partlySent, {
                            sent: units("delivered"),
                            total: units("quantity"),
                            numbers: arrived.map((n) => n.number).join(", "),
                          })}
                        </p>
                      )}
                      {underway.map((note) => (
                        <Trip
                          key={note.id}
                          label={<Badge variant="outline">{note.number}</Badge>}
                          items={
                            inParts && (
                              <ItemsButton
                                title={`${customer} · ${note.number}`}
                                items={note.lines.map((l) => ({
                                  ...l.product,
                                  qty: Number(l.quantity),
                                }))}
                              />
                            )
                          }
                        >
                          <SuratJalanActions
                            note={{
                              id: note.id,
                              number: note.number,
                              delivered: false,
                              hasProof: !!note.proofPath,
                            }}
                            customer={customer}
                          />
                        </Trip>
                      ))}
                      {left.length > 0 && (
                        <Trip
                          label={
                            <Badge variant="secondary">
                              {sale.notes.length > 0
                                ? fill(t.unitsLeft, { n: units("left") })
                                : t.pendingDelivery}
                            </Badge>
                          }
                        >
                          <CreateSuratJalan
                            saleId={sale.id}
                            customer={customer}
                            goods={left.map(({ productId, sku, name, left }) => ({
                              productId,
                              sku,
                              name,
                              left,
                            }))}
                            rest={sale.notes.length > 0}
                          />
                        </Trip>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {waiting.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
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
                <TableHead>{t.itemsTitle}</TableHead>
                <TableHead>{t.suratJalan}</TableHead>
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
                      <p className="text-xs text-muted-foreground">
                        <span className="sm:hidden">{date} · </span>
                        {note.sale.reference}
                      </p>
                    </TableCell>
                    <TableCell>
                      <ItemsButton
                        title={`${note.sale.customer.name} · ${note.number}`}
                        items={note.lines.map((l) => ({ ...l.product, qty: Number(l.quantity) }))}
                      />
                    </TableCell>
                    <TableCell className="whitespace-normal max-sm:col-span-2">
                      <Trip label={<Badge variant="outline">{note.number}</Badge>}>
                        <SuratJalanActions
                          note={{
                            id: note.id,
                            number: note.number,
                            delivered: true,
                            hasProof: !!note.proofPath,
                          }}
                          customer={note.sale.customer.name}
                        />
                      </Trip>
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

/** One surat jalan, or what still needs one, with its buttons on the right. */
function Trip({
  label,
  items,
  children,
}: {
  label: ReactNode;
  items?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        {label}
        {items}
      </div>
      {children}
    </div>
  );
}
