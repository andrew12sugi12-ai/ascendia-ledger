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
