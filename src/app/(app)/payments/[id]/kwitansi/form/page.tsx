import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getPaymentForReceipt } from "@/server/services/payments.service";
import { formatIDR, toNumber } from "@/lib/currency";
import { terbilangRupiah } from "@/lib/terbilang";
import { PaymentType, PaymentMethod } from "@/generated/prisma";
import { LetterheadCompact } from "@/components/layout/letterhead-compact";
import { CarbonCopies } from "@/components/layout/carbon-copies";
import { DocumentCopy } from "@/components/layout/document-copy";

const CITY = "Semarang";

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

export default async function KwitansiFormPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const r = dict.reports;
  const { id } = await params;
  const payment = await getPaymentForReceipt(id);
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

  const copies = [
    { per: r.forPayer, original: true },
    { per: r.forArchive, original: false },
  ];

  const row = (label: string, value: string, italic = false) => (
    <div className="flex gap-2">
      <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
      <span>:</span>
      <span className={italic ? "flex-1 font-medium italic" : "flex-1 font-medium"}>
        {value}
      </span>
    </div>
  );

  const body = (
    <div className="space-y-2 text-[11px] leading-tight">
      <LetterheadCompact
        companyName={r.companyName}
        address={r.companyAddress}
        phone={r.companyPhone}
        email={r.companyEmail}
      />

      <div className="flex items-end justify-between">
        <div>
          <p className="text-base font-bold uppercase tracking-wide">{r.kwitansiTitle}</p>
          <p>
            {r.kwitansiNo}: <span className="font-mono font-medium">{number}</span>
          </p>
        </div>
        <p>
          {CITY}, {dateStr}
        </p>
      </div>

      <div className="space-y-1 border-y py-1.5">
        {row(r.receivedFrom, payer)}
        {row(r.amountInWords, terbilangRupiah(amount), true)}
        {row(r.forPaymentOf, purpose)}
        {row(r.paymentMethodLabel, method)}
      </div>

      <div className="flex items-end justify-between pt-1">
        <div className="rounded border-2 border-foreground px-3 py-1.5">
          <span className="text-base font-bold">{formatIDR(amount)}</span>
        </div>
        <div className="text-center">
          <p className="text-muted-foreground">{r.receivedBy},</p>
          <div className="mt-10 border-t pt-0.5 font-medium">{r.companyName}</div>
        </div>
      </div>

      {amount > 5_000_000 && (
        <p className="text-[8px] text-muted-foreground">{r.materaiNote}</p>
      )}
    </div>
  );

  return (
    <CarbonCopies
      copyCount={copies.length}
      cetakLabel={r.cetak}
      cetakRangkapLabel={r.cetakRangkap}
    >
      {copies.map((c, i) => (
        <DocumentCopy
          key={i}
          index={i}
          label={`${r.lembar} ${i + 1}/${copies.length} · ${c.per}${
            c.original ? ` (${r.copyOriginal})` : ""
          }`}
        >
          {body}
        </DocumentCopy>
      ))}
    </CarbonCopies>
  );
}
