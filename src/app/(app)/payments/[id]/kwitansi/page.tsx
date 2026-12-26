import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getPaymentForReceipt } from "@/server/services/payments.service";
import { formatIDR, toNumber } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import { PaymentType, PaymentMethod } from "@/generated/prisma";
import { Letterhead } from "@/components/layout/letterhead";
import { PrintButton } from "@/components/reports/print-button";
import { LinkButton } from "@/components/ui/link-button";

const CITY = "Semarang";

// The <title> becomes the default filename when the browser saves the page as
// PDF, so name the file after the kwitansi's unique code.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const payment = await getPaymentForReceipt(id);
  const code = payment?.reference || id.slice(0, 8).toUpperCase();
  return { title: `Kwitansi-${code.replace(/[^\w.-]+/g, "-")}` };
}

export default async function KwitansiPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const r = dict.reports;
  const { id } = await params;
  const payment = await getPaymentForReceipt(id);
  // A kwitansi is issued by whoever RECEIVES the money — here, us receiving from
  // a customer. A supplier payment is the other party's receipt to give us.
  if (!payment || payment.type !== PaymentType.CUSTOMER_RECEIPT) notFound();

  const amount = toNumber(payment.amount);
  const payer = payment.customer?.name ?? "—";
  const purpose = payment.memo || payment.reference || r.paymentPurposeFallback;
  const number = payment.reference || payment.id.slice(0, 8).toUpperCase();
  const dateStr = payment.date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const methodName: Record<PaymentMethod, string> = {
    CASH: r.methodCash,
    TRANSFER: r.methodTransfer,
    GIRO: r.methodGiro,
    CEK: r.methodCek,
  };
  let method = methodName[payment.method];
  if (
    (payment.method === PaymentMethod.GIRO || payment.method === PaymentMethod.CEK) &&
    payment.instrumentNumber
  ) {
    method += ` No. ${payment.instrumentNumber}`;
    if (payment.instrumentBank) method += ` — ${payment.instrumentBank}`;
  }

  const row = (label: string, value: string, italic = false) => (
    <div className="flex gap-3 py-1.5">
      <span className="w-40 shrink-0 text-muted-foreground">{label}</span>
      <span className="text-muted-foreground">:</span>
      <span className={italic ? "flex-1 font-medium italic" : "flex-1 font-medium"}>
        {value}
      </span>
    </div>
  );

  return (
    <div className="space-y-5 text-sm">
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <LinkButton href={`/payments/${id}/kwitansi/form`} variant="outline">
          {r.formVersion}
        </LinkButton>
        <PrintButton />
      </div>

      <Letterhead
        companyName={r.companyName}
        address={r.companyAddress}
        phone={r.companyPhone}
        email={r.companyEmail}
        web={r.companyWeb}
      />

      <div className="text-center">
        <p className="font-heading text-2xl font-bold uppercase tracking-wide">
          {r.kwitansiTitle}
        </p>
        <p className="text-sm">
          {r.kwitansiNo}: <span className="font-mono font-medium">{number}</span>
        </p>
      </div>

      <div className="border-y py-2">
        {row(r.receivedFrom, payer)}
        {row(r.amountInWords, terbilangRupiah(amount), true)}
        {row(r.forPaymentOf, purpose)}
        {row(r.paymentMethodLabel, method)}
      </div>

      <div className="flex items-end justify-between gap-6 pt-2">
        <div className="rounded-md border-2 border-foreground px-4 py-3">
          <span className="text-xl font-bold">{formatIDR(amount)}</span>
        </div>
        <div className="text-center text-sm">
          <p>
            {CITY}, {dateStr}
          </p>
          <p className="mt-1 text-muted-foreground">{r.receivedBy},</p>
          <div className="mt-16 border-t pt-1 font-medium">{r.companyName}</div>
        </div>
      </div>

      {amount > 5_000_000 && (
        <p className="text-[10px] text-muted-foreground">{r.materaiNote}</p>
      )}
    </div>
  );
}
