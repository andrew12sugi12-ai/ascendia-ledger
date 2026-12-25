import { prisma } from "@/lib/prisma";
import { PaymentType } from "@/generated/prisma";
import {
  isWhatsAppConfigured,
  sendWhatsAppTemplate,
  templateNameForKind,
} from "@/lib/whatsapp";
import { waPhone } from "@/lib/phone";
import { docPdfUrl } from "@/lib/doc-token";

const idMoney = new Intl.NumberFormat("id-ID");
const idDate = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

// Auto-send a WhatsApp payment confirmation to the customer when a receipt is
// recorded. This is a DETECTIVE control against skimming/lapping: the customer
// gets an independent, company-issued confirmation of the exact amount, date and
// invoice — so a collector who pockets cash (never posts it) produces no
// confirmation, and one who misapplies it (lapping) produces a confirmation for
// the wrong invoice/amount that the customer will dispute.
//
// Confirmations are COLD (we initiate), so they can ONLY go out as an approved
// template. The function is deliberately inert — it no-ops, never throws — until
// WhatsApp is configured AND a `payment` template name is set
// (WHATSAPP_TEMPLATE_PAYMENT). A messaging failure must never roll back or block
// the payment itself, so callers invoke this AFTER the payment transaction
// commits, best-effort.
//
// Template contract (konfirmasi_pembayaran), body params in order:
//   {{1}} customer name   {{2}} amount (no "Rp" — the template supplies it)
//   {{3}} date            {{4}} invoice / reference
export async function sendPaymentConfirmation(paymentId: string): Promise<void> {
  try {
    if (!isWhatsAppConfigured()) return;
    const templateName = templateNameForKind("payment");
    if (!templateName) return; // no approved template configured yet → stay silent

    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      include: { customer: { select: { id: true, name: true, phone: true } } },
    });
    if (!payment) return;
    if (payment.type !== PaymentType.CUSTOMER_RECEIPT) return; // only customer receipts
    if (!payment.customer) return;

    const to = waPhone(payment.customer.phone);
    if (!to) return;

    const name = payment.customer.name;
    const amount = idMoney.format(Math.round(Number(payment.amount)));
    const date = idDate.format(payment.date);
    const invoice = payment.reference || payment.instrumentNumber || "pelunasan";

    // Attach the official Kwitansi PDF via a signed, expiring public link, so
    // the customer receives the receipt document itself (the template must be
    // created with a DOCUMENT header). No link (e.g. no APP_BASE_URL) → sent
    // without an attachment.
    const docLink = docPdfUrl("kwitansi", payment.id);
    const code = (payment.reference || payment.id.slice(0, 8).toUpperCase()).replace(
      /[^\w.-]+/g,
      "-",
    );
    const result = await sendWhatsAppTemplate(
      to,
      templateName,
      [name, amount, date, invoice],
      "id",
      undefined,
      docLink ? { link: docLink, filename: `Kwitansi-${code}.pdf` } : undefined,
    );

    // Record the outbound message so the confirmation shows in the customer's
    // conversation thread and is auditable.
    await prisma.whatsappMessage.create({
      data: {
        customerId: payment.customer.id,
        direction: "OUTBOUND",
        status: result.ok ? "SENT" : "FAILED",
        body: `Konfirmasi pembayaran Rp${amount} pada ${date} untuk ${invoice}.`,
        kind: "payment",
        templateName,
        waMessageId: result.ok ? result.messageId ?? undefined : undefined,
        error: result.ok ? undefined : result.message ?? result.reason,
        createdById: payment.createdById,
      },
    });
  } catch {
    // Best-effort: never let a notification failure affect the payment flow.
  }
}

const safeCode = (s: string) => s.replace(/[^\w.-]+/g, "-");

// Auto-send the Faktur to the customer when an order is APPROVED — the accounting
// event that makes the invoice valid and puts it on the warehouse queue. Cold, so
// template-only; inert (no-op, never throws) until WhatsApp is configured AND an
// `invoice` template name is set (WHATSAPP_TEMPLATE_INVOICE). Called best-effort
// AFTER approval commits, so a messaging failure never affects the order.
// Template contract (invoice), body params in order:
//   {{1}} customer name  {{2}} invoice no  {{3}} amount (no "Rp")  {{4}} due date
export async function sendInvoiceNotice(saleId: string, userId?: string): Promise<void> {
  try {
    if (!isWhatsAppConfigured()) return;
    const templateName = templateNameForKind("invoice");
    if (!templateName) return;

    const sale = await prisma.sale.findUnique({
      where: { id: saleId },
      select: {
        reference: true,
        dueDate: true,
        totalAmount: true,
        ppnAmount: true,
        customer: { select: { id: true, name: true, phone: true } },
      },
    });
    if (!sale?.customer) return;
    const to = waPhone(sale.customer.phone);
    if (!to) return;

    const name = sale.customer.name;
    const invoiceNo = sale.reference || saleId.slice(0, 8).toUpperCase();
    const amount = idMoney.format(Math.round(Number(sale.totalAmount) + Number(sale.ppnAmount)));
    const due = sale.dueDate ? idDate.format(sale.dueDate) : "-";
    const docLink = docPdfUrl("invoice", saleId);

    const result = await sendWhatsAppTemplate(
      to,
      templateName,
      [name, invoiceNo, amount, due],
      "id",
      undefined,
      docLink ? { link: docLink, filename: `Faktur-${safeCode(invoiceNo)}.pdf` } : undefined,
    );

    await prisma.whatsappMessage.create({
      data: {
        customerId: sale.customer.id,
        direction: "OUTBOUND",
        status: result.ok ? "SENT" : "FAILED",
        body: `Faktur ${invoiceNo} sebesar Rp${amount}, jatuh tempo ${due}.`,
        kind: "invoice",
        templateName,
        waMessageId: result.ok ? result.messageId ?? undefined : undefined,
        error: result.ok ? undefined : result.message ?? result.reason,
        createdById: userId,
      },
    });
  } catch {
    // Best-effort: never let a notification failure affect the order flow.
  }
}

// Auto-send the Surat Jalan when the warehouse ISSUES it (goods dispatched with
// the driver). Cold, template-only; inert until configured AND a `suratJalan`
// template name is set (WHATSAPP_TEMPLATE_SURATJALAN). Best-effort, never throws.
// Template contract (surat jalan), body params in order:
//   {{1}} customer name  {{2}} surat jalan no  {{3}} date
export async function sendDeliveryNotice(deliveryNoteId: string, userId?: string): Promise<void> {
  try {
    if (!isWhatsAppConfigured()) return;
    const templateName = templateNameForKind("suratJalan");
    if (!templateName) return;

    const note = await prisma.deliveryNote.findUnique({
      where: { id: deliveryNoteId },
      select: {
        number: true,
        date: true,
        sale: { select: { customer: { select: { id: true, name: true, phone: true } } } },
      },
    });
    const customer = note?.sale.customer;
    if (!note || !customer) return;
    const to = waPhone(customer.phone);
    if (!to) return;

    const date = idDate.format(note.date);
    const docLink = docPdfUrl("suratjalan", deliveryNoteId);

    const result = await sendWhatsAppTemplate(
      to,
      templateName,
      [customer.name, note.number, date],
      "id",
      undefined,
      docLink ? { link: docLink, filename: `SuratJalan-${safeCode(note.number)}.pdf` } : undefined,
    );

    await prisma.whatsappMessage.create({
      data: {
        customerId: customer.id,
        direction: "OUTBOUND",
        status: result.ok ? "SENT" : "FAILED",
        body: `Surat Jalan ${note.number} tanggal ${date}.`,
        kind: "suratJalan",
        templateName,
        waMessageId: result.ok ? result.messageId ?? undefined : undefined,
        error: result.ok ? undefined : result.message ?? result.reason,
        createdById: userId,
      },
    });
  } catch {
    // Best-effort: never let a notification failure affect the warehouse flow.
  }
}
