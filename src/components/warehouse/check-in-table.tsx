import { ConfirmReceipt } from "@/components/warehouse/confirm-receipt";
import { ItemsButton } from "@/components/warehouse/items-button";
import { ReturnReceipt } from "@/components/warehouse/return-receipt";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";

type Document = {
  /** A return that is booked once the warehouse has counted it. */
  pending?: boolean;
  id: string;
  date: Date;
  receivedAt: Date | null;
  receiptDiscrepancy: boolean;
  receiptNote: string | null;
  lines: {
    id: string;
    quantity: { toString(): string };
    receivedQty: { toString(): string } | null;
    damagedQty?: { toString(): string };
    product: { sku: string; name: string };
  }[];
};

const toCount = (doc: Document) =>
  doc.lines.map((l) => ({ id: l.id, ...l.product, qty: Number(l.quantity) }));

/** Goods to check in: purchases from suppliers, or returns from tokos. */
export async function CheckInTable({
  kind,
  rows,
  empty,
}: {
  kind: "purchase" | "return";
  rows: { party: string; number: string | null; doc: Document }[];
  empty: string;
}) {
  const t = (await getDict()).warehouse;
  return (
    <Table cards>
      <TableHeader>
        <TableRow>
          <TableHead>{t.date}</TableHead>
          <TableHead>{kind === "return" ? t.customer : t.supplier}</TableHead>
          <TableHead>{t.itemsTitle}</TableHead>
          <TableHead>{t.status}</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ party, number, doc }) => {
          const date = doc.date.toLocaleDateString("id-ID");
          return (
            <TableRow key={doc.id}>
              <TableCell className="max-sm:hidden">{date}</TableCell>
              <TableCell className="whitespace-normal">
                <p className="font-medium">{party}</p>
                <p className="text-xs text-muted-foreground">
                  <span className="sm:hidden">
                    {date}
                    {number && " · "}
                  </span>
                  {number}
                </p>
              </TableCell>
              <TableCell>
                <ItemsButton
                  title={number ? `${party} · ${number}` : party}
                  items={doc.lines.map((l) => ({
                    ...l.product,
                    qty: Number(l.quantity),
                    arrived: l.receivedQty === null ? null : Number(l.receivedQty),
                    damaged: Number(l.damagedQty ?? 0),
                  }))}
                />
              </TableCell>
              <TableCell className="whitespace-normal">
                {doc.receivedAt ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <Badge variant="outline">
                      {fill(t.receivedOn, { date: doc.receivedAt.toLocaleDateString("id-ID") })}
                    </Badge>
                    {doc.receiptDiscrepancy && <Badge variant="destructive">{t.discrepancy}</Badge>}
                    {doc.receiptNote && (
                      <p className="w-full text-xs text-muted-foreground">{doc.receiptNote}</p>
                    )}
                  </div>
                ) : (
                  <Badge variant="secondary">{t.notReceived}</Badge>
                )}
              </TableCell>
              <TableCell className="text-right">
                {doc.receivedAt ? null : doc.pending ? (
                  <ReturnReceipt id={doc.id} lines={toCount(doc)} />
                ) : (
                  <ConfirmReceipt id={doc.id} kind={kind} lines={toCount(doc)} />
                )}
              </TableCell>
            </TableRow>
          );
        })}
        {rows.length === 0 && (
          <TableRow>
            <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
              {empty}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
