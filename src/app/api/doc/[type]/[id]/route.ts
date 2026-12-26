import { NextResponse } from "next/server";
import type { ReactElement } from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { verifyDocToken, type DocType } from "@/lib/doc-token";
import { dueDateOf, isPosted } from "@/server/sale-status";
import { getSale } from "@/server/services/sales.service";
import { getPaymentForReceipt } from "@/server/services/payments.service";
import { getDeliveryNoteForPrint } from "@/server/services/warehouse.service";
import { getCustomerStatement } from "@/server/services/statement.service";
import { formatIDR, toNumber } from "@/lib/currency";
import { isPastDue } from "@/lib/due";
import { terbilangRupiah } from "@/lib/terbilang";
import { COMPANY_TAX, ppnDpp, formatNpwp } from "@/lib/company";
import { PaymentType, PaymentMethod } from "@/generated/prisma";
import { invoicePdf, kwitansiPdf, suratJalanPdf, statementPdf } from "@/server/pdf/documents";

export const runtime = "nodejs";

const DOC_TYPES: DocType[] = ["invoice", "kwitansi", "suratjalan", "statement"];

function dmy(d: Date) {
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit", year: "numeric" });
}
function longDate(d: Date) {
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}
function safe(code: string) {
  return code.replace(/[^\w.-]+/g, "-");
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ type: string; id: string }> }
) {
  const { type, id } = await params;
  if (!DOC_TYPES.includes(type as DocType)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const docType = type as DocType;
  const token = new URL(req.url).searchParams.get("t");
  if (!verifyDocToken(docType, id, token)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  let element: ReactElement<DocumentProps>;
  let filename: string;

  if (docType === "invoice") {
    const sale = await getSale(id);
    if (!sale || !isPosted(sale.status)) return new NextResponse("Not found", { status: 404 });
    const due = dueDateOf(sale);
    const total = Number(sale.totalAmount); // net goods, after potongan
    const discount = Number(sale.discountAmount);
    const subtotal = total + discount; // gross goods
    const discountRatePct = sale.discountRatePct != null ? Number(sale.discountRatePct) : null;
    const ppn = Number(sale.ppnAmount);
    const gross = total + ppn;
    const code = sale.reference || sale.id.slice(0, 8).toUpperCase();
    element = invoicePdf({
      no: code,
      customerPo: sale.customerPo || undefined,
      date: dmy(sale.date),
      dueDate: due ? dmy(due) : undefined,
      isPpn: sale.isPpn,
      ppnLabel: "PPN",
      fakturNumber: sale.fakturNumber || undefined,
      npwp: sale.isPpn && COMPANY_TAX.npwp ? formatNpwp(COMPANY_TAX.npwp) : undefined,
      customer: {
        name: sale.customer.name,
        address: sale.customer.address || undefined,
        phone: sale.customer.phone || undefined,
      },
      lines: sale.lines.map((l) => ({
        sku: l.product.sku,
        name: l.product.name,
        qty: String(Number(l.quantity)),
        unitPrice: formatIDR(l.unitPrice),
        lineTotal: formatIDR(l.lineTotal),
      })),
      subtotal: formatIDR(subtotal),
      discount: discount > 0 ? formatIDR(discount) : undefined,
      discountRatePct: discount > 0 ? discountRatePct : null,
      net: discount > 0 ? formatIDR(total) : undefined,
      dpp: sale.isPpn ? formatIDR(ppnDpp(total)) : undefined,
      ppn: sale.isPpn ? formatIDR(ppn) : undefined,
      total: formatIDR(gross),
      terbilang: terbilangRupiah(gross),
    });
    filename = `Faktur-${safe(code)}.pdf`;
  } else if (docType === "kwitansi") {
    const payment = await getPaymentForReceipt(id);
    if (!payment || payment.type !== PaymentType.CUSTOMER_RECEIPT) {
      return new NextResponse("Not found", { status: 404 });
    }
    const amount = toNumber(payment.amount);
    const code = payment.reference || payment.id.slice(0, 8).toUpperCase();
    const methodName: Record<PaymentMethod, string> = {
      CASH: "Tunai",
      TRANSFER: "Transfer bank",
      GIRO: "Giro",
      CEK: "Cek",
    };
    let method = methodName[payment.method];
    if (
      (payment.method === PaymentMethod.GIRO || payment.method === PaymentMethod.CEK) &&
      payment.instrumentNumber
    ) {
      method += ` No. ${payment.instrumentNumber}`;
      if (payment.instrumentBank) method += ` — ${payment.instrumentBank}`;
    }
    element = kwitansiPdf({
      no: code,
      date: longDate(payment.date),
      payer: payment.customer?.name ?? "—",
      purpose: payment.memo || payment.reference || "Pembayaran / pelunasan",
      method,
      amount: formatIDR(amount),
      terbilang: terbilangRupiah(amount),
      showMaterai: amount > 5_000_000,
    });
    filename = `Kwitansi-${safe(code)}.pdf`;
  } else if (docType === "suratjalan") {
    const note = await getDeliveryNoteForPrint(id);
    if (!note) return new NextResponse("Not found", { status: 404 });
    const fmtQty = (n: number) =>
      new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
    element = suratJalanPdf({
      no: note.number,
      date: dmy(note.date),
      recipient: note.sale.customer.name,
      address: note.sale.customer.address || undefined,
      driver: note.driver || undefined,
      vehicle: note.vehicle || undefined,
      order: note.sale.reference || note.sale.id.slice(0, 8),
      lines: note.sale.lines.map((l) => ({
        sku: l.product.sku,
        name: l.product.name,
        qty: fmtQty(Number(l.quantity)),
      })),
      notes: note.notes || undefined,
    });
    filename = `SuratJalan-${safe(note.number)}.pdf`;
  } else {
    const st = await getCustomerStatement(id);
    if (!st) return new NextResponse("Not found", { status: 404 });
    element = statementPdf({
      asOf: longDate(st.asOf),
      customer: {
        name: st.customer.name,
        address: st.customer.address || undefined,
        phone: st.customer.phone || undefined,
      },
      items: st.items.map((it) => ({
        no: it.no,
        date: it.date ? dmy(it.date) : "—",
        dueDate: it.dueDate ? dmy(it.dueDate) : "—",
        overdue: !!it.dueDate && isPastDue(it.dueDate),
        amount: formatIDR(it.open),
      })),
      note: st.rebateNote,
      total: formatIDR(st.total),
      terbilang: terbilangRupiah(st.total),
    });
    filename = `Tagihan-${safe(st.customer.name)}.pdf`;
  }

  const buf = await renderToBuffer(element);
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
