"use server";

import { prisma } from "@/lib/prisma";
import { docPdfUrl } from "@/lib/doc-token";
import { waPhone } from "@/lib/phone";
import {
  isWhatsAppConfigured,
  sendWhatsAppTemplate,
  sendWhatsAppText,
  templateNameForKind,
  whatsAppProvider,
  type WhatsAppSendResult,
} from "@/lib/whatsapp";
import { mutate, requireAccounting, requireAdmin, requireRole, run } from "@/server/action";
import { UserError } from "@/server/errors";
import {
  getConversation,
  getCustomerDocuments,
  getSaleDocument,
} from "@/server/services/communication.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

// Salesmen may read the conversation with their own toko, but not send: that is
// for accounting. They see no other toko, the same as on My Toko.
async function requireReader(customerId: string) {
  const user = await requireRole("ADMIN", "BOOKKEEPER", "SALESMAN");
  if (user.role !== "SALESMAN") return;
  const me = await getSalesmanForUser(user.id);
  const own = me && (await prisma.customer.count({ where: { id: customerId, salesmanId: me.id } }));
  if (!own) throw new UserError("This is not one of your toko.", "Ini bukan toko Anda.");
}

export async function getCustomerDocumentsAction(customerId: string) {
  return run(async () => {
    await requireReader(customerId);
    return getCustomerDocuments(customerId);
  });
}

export async function getConversationAction(customerId: string) {
  return run(async () => {
    await requireReader(customerId);
    return getConversation(customerId);
  });
}

const plainIDR = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const idDate = (d: Date) =>
  d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
const safeCode = (s: string) => s.replace(/[^\w.-]+/g, "-");

type Message = { params: string[]; document?: { link: string; filename: string } };

/**
 * The template variables and PDF for a message (see docs/whatsapp-templates.md).
 * Each template carries its document via a signed, expiring link, so in Meta it
 * must be created with a DOCUMENT header.
 */
async function templateMessage(
  kind: string,
  text: string,
  customerId: string,
  saleId?: string
): Promise<Message> {
  const attach = (link: string | null, filename: string) =>
    link ? { link, filename } : undefined;
  if (kind === "reminder") {
    // pengingat_pembayaran: {{1}} = the composed text.
    const link = docPdfUrl("statement", customerId);
    return { params: [text], document: attach(link, "Surat-Tagihan.pdf") };
  }
  const sale = saleId ? await getSaleDocument(saleId) : null;
  if (!sale || sale.customer.id !== customerId) return { params: [text] };
  const { name } = sale.customer;
  if (kind === "invoice") {
    // pemberitahuan_invoice: name, invoice no, amount (no "Rp"), due date.
    const due = sale.dueDate ? idDate(sale.dueDate) : "-";
    return {
      params: [name, sale.invoiceNo, plainIDR.format(sale.amount), due],
      document: attach(
        docPdfUrl("invoice", sale.saleId),
        `Faktur-${safeCode(sale.invoiceNo)}.pdf`
      ),
    };
  }
  if (kind === "suratJalan" && sale.delivery) {
    // pemberitahuan_pengiriman: name, surat jalan no, its date.
    const { id, number, date } = sale.delivery;
    return {
      params: [name, number, idDate(date)],
      document: attach(docPdfUrl("suratjalan", id), `SuratJalan-${safeCode(number)}.pdf`),
    };
  }
  return { params: [text] };
}

/** Show why a message was not sent. The provider's own words are for the log. */
function assertSent(result: WhatsAppSendResult) {
  if (result.ok) return;
  if (result.reason === "not_configured") {
    throw new UserError(
      "WhatsApp is not connected yet, so send it by hand for now.",
      "WhatsApp belum terhubung, jadi kirim manual dulu."
    );
  }
  if (result.reason === "no_phone") {
    throw new UserError(
      "This customer has no valid phone number.",
      "Pelanggan ini belum punya nomor telepon yang benar."
    );
  }
  throw new UserError(
    "WhatsApp could not send this message. Try again later.",
    "WhatsApp gagal mengirim pesan ini. Coba lagi nanti."
  );
}

export async function sendWhatsAppMessageAction(input: {
  customerId: string;
  message: string;
  kind: "reminder" | "invoice" | "suratJalan" | "free";
  docId?: string;
}) {
  return mutate(async () => {
    const user = await requireAccounting();
    const text = input.message.trim();
    if (!text) throw new UserError("Write a message first.", "Tulis pesannya dulu.");

    const customer = await prisma.customer.findUnique({
      where: { id: input.customerId },
      select: { phone: true },
    });
    const to = waPhone(customer?.phone);
    if (!to) return assertSent({ ok: false, reason: "no_phone" });
    if (!isWhatsAppConfigured()) return assertSent({ ok: false, reason: "not_configured" });

    const templateName = templateNameForKind(input.kind);
    let result: WhatsAppSendResult;
    if (templateName) {
      const { params, document } = await templateMessage(
        input.kind,
        text,
        input.customerId,
        input.docId
      );
      result = await sendWhatsAppTemplate(to, templateName, params, "id", undefined, document);
    } else {
      result = await sendWhatsAppText(to, text);
    }

    // Log it either way, so that the thread is a complete record.
    await prisma.whatsappMessage.create({
      data: {
        customerId: input.customerId,
        direction: "OUTBOUND",
        status: result.ok ? "SENT" : "FAILED",
        body: text,
        kind: input.kind,
        templateName,
        waMessageId: result.ok ? result.messageId : null,
        error: result.ok ? null : (result.message ?? result.reason),
        createdById: user.id,
      },
    });
    assertSent(result);
  });
}

// Admin-only connectivity check. Confirms the active provider's credentials
// work end to end and surfaces the provider's real error message when they
// don't — useful for setup and for demonstrating the integration during review.
//
// - Twilio / Gupshup: sends a plain text body. On Twilio's sandbox this works
//   once the recipient has joined; on either, free-form text works inside the
//   24h customer-service window (no approved template required).
// - Meta: sends the always-approved `hello_world` template (no variables).
export async function sendWhatsAppTestAction(toPhone: string, phoneNumberIdOverride?: string) {
  return run(async () => {
    await requireAdmin();
    const to = waPhone(toPhone);
    const result =
      whatsAppProvider() === "meta"
        ? await sendWhatsAppTemplate(
            to,
            "hello_world",
            [],
            "en_US",
            phoneNumberIdOverride?.trim() || undefined
          )
        : await sendWhatsAppText(to, "✅ Tes koneksi WhatsApp dari Ascendia ERP berhasil.");
    if (!result.ok && result.reason === "api_error" && result.message) {
      throw new UserError(result.message, result.message);
    }
    assertSent(result);
  });
}
