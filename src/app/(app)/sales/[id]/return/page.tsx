import { notFound, redirect } from "next/navigation";
import { SalesReturnForm } from "@/components/returns/sales-return-form";
import { getDict } from "@/lib/i18n/server";
import { isPosted } from "@/server/sale-status";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";
import { getSaleForReturn, returnBasis } from "@/server/services/sales-return.service";

export default async function SaleReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, sale] = await Promise.all([getDict(), getSaleForReturn(id)]);
  if (!sale) notFound();
  if (!isPosted(sale.status)) redirect(`/sales/${sale.id}`);

  // Returns are counted per product and price. When two lines are the same, what
  // came back is taken off the first one first.
  const keyOf = (l: { productId: string; unitPrice: { toString(): string } }) =>
    `${l.productId}|${Number(l.unitPrice)}`;
  const returned = new Map<string, number>();
  for (const l of sale.salesReturns.flatMap((r) => r.lines)) {
    returned.set(keyOf(l), (returned.get(keyOf(l)) ?? 0) + Number(l.quantity));
  }
  const lines = sale.lines.map((l) => {
    const sold = Number(l.quantity);
    const left = returned.get(keyOf(l)) ?? 0;
    const alreadyReturned = Math.min(sold, left);
    returned.set(keyOf(l), left - alreadyReturned);
    return {
      saleLineId: l.id,
      sku: l.product.sku,
      name: l.product.name,
      sold,
      alreadyReturned,
      unitPrice: Number(l.unitPrice),
    };
  });

  const { code, name } = sale.paymentAccount;
  const onCredit = code === POSTING_ACCOUNTS.receivable.code;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{dict.returns.returnTitle}</h1>
        <p className="text-sm text-muted-foreground">
          {dict.returns.againstSale}: {sale.customer.name} · {sale.date.toLocaleDateString("id-ID")}
          {sale.reference ? ` · ${sale.reference}` : ""}
        </p>
        <p className="max-w-2xl text-sm text-muted-foreground">{dict.returns.recordHelp}</p>
      </div>
      <SalesReturnForm
        saleId={sale.id}
        lines={lines}
        basis={returnBasis(sale)}
        refundFrom={onCredit ? null : `${code} — ${name}`}
      />
    </div>
  );
}
