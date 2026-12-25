"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import {
  getCustomerDocuments,
  getConversation,
  type CustomerDoc,
  type ConversationMessage,
} from "@/server/services/communication.service";
import {
  isWhatsAppConfigured,
  sendWhatsAppText,
  sendWhatsAppTemplate,
  templateNameForKind,
  whatsAppProvider,
} from "@/lib/whatsapp";
import { waPhone } from "@/lib/phone";
import { docPdfUrl } from "@/lib/doc-token";

// Salesmen may VIEW the conversation and documents, but not send — sending is
// restricted to accounting roles.
const ROLES = ["ADMIN", "BOOKKEEPER", "SALESMAN"];
const SEND_ROLES = ["ADMIN", "BOOKKEEPER"];

async function requireRole(roles: string[]) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || !role || !roles.includes(role)) {
    throw new Error("Not authorized");
  }
  return session.user;
}

export async function getCustomerDocumentsAction(
  customerId: string
): Promise<{ ok: true; docs: CustomerDoc[] } | { ok: false; message: string }> {
  try {
    await requireRole(ROLES);
    const docs = await getCustomerDocuments(customerId);
    return { ok: true, docs };
  } catch {
    return { ok: false, message: "Could not load documents." };
  }
}

export async function getConversationAction(
  customerId: string
): Promise<{ ok: true; messages: ConversationMessage[] } | { ok: false; message: string }> {
  try {
    await requireRole(ROLES);
    const messages = await getConversation(customerId);
    return { ok: true, messages };
  } catch {
    return { ok: false, message: "Could not load conversation." };
  }
}

// Send via the Cloud API and log the message to the conversation. Returns
// not_configured until the env vars are set (UI then falls back to manual).
const plainIDR = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });
const idDate = (d: Date) =>
  d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
const safeCode = (s: string) => s.replace(/[^\w.-]+/g, "-");

export async function sendWhatsAppMessageAction(input: {
  customerId: string;
  message: string;
  kind?: string;
  docId?: string;
}): Promise<
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "no_phone" | "api_error" | "not_authorized"; message?: string }
> {
  let user;
  try {
    user = await requireRole(SEND_ROLES);
  } catch {
    return { ok: false, reason: "not_authorized" };
  }

  const body = input.message?.trim();
  if (!body) return { ok: false, reason: "api_error", message: "Empty message" };
  if (!isWhatsAppConfigured()) return { ok: false, reason: "not_configured" };

  const customer = await prisma.customer.findUnique({
    where: { id: input.customerId },
    select: { phone: true },
  });
  const to = waPhone(customer?.phone);
  if (!to) return { ok: false, reason: "no_phone" };

  const kind = input.kind ?? "free";
  const templateName = templateNameForKind(kind);

  // Build the template's positional variables and the attached PDF to match the
  // approved Meta templates (see docs/whatsapp-templates.md). Each template
  // carries its document via a signed, expiring link, so it must be created
  // with a DOCUMENT header. `params` defaults to the composed text as a single
  // {{1}} (reminder wrapper); `body` is also the free-text fallback when no
  // template is configured (in-window sends).
  let params: string[] = [body];
  let headerDoc: { link: string; filename: string } | undefined;

  if (kind === "reminder") {
    // pengingat_pembayaran: {{1}} = composed pay-now text + attached Surat Tagihan.
    const link = docPdfUrl("statement", input.customerId);
    if (link) headerDoc = { link, filename: "Surat-Tagihan.pdf" };
  } else if ((kind === "invoice" || kind === "suratJalan") && input.docId) {
    const sale = await prisma.sale.findUnique({
      where: { id: input.docId },
      select: {
        reference: true,
        date: true,
        dueDate: true,
        totalAmount: true,
        ppnAmount: true,
        customer: { select: { name: true } },
        deliveryNotes: { select: { id: true, number: true }, orderBy: { date: "desc" }, take: 1 },
      },
    });
    if (sale) {
      const name = sale.customer.name;
      const invoiceNo = sale.reference || input.docId.slice(0, 8).toUpperCase();
      if (kind === "invoice") {
        // pemberitahuan_invoice: {{1}} name, {{2}} invoice no, {{3}} amount (no "Rp"), {{4}} due date.
        const amount = plainIDR.format(Number(sale.totalAmount) + Number(sale.ppnAmount));
        const due = sale.dueDate ? idDate(sale.dueDate) : "-";
        params = [name, invoiceNo, amount, due];
        const link = docPdfUrl("invoice", input.docId);
        if (link) headerDoc = { link, filename: `Faktur-${safeCode(invoiceNo)}.pdf` };
      } else {
        // pemberitahuan_pengiriman: {{1}} name, {{2}} surat jalan no, {{3}} date.
        const delivery = sale.deliveryNotes[0];
        const sjNo = delivery?.number ?? invoiceNo;
        params = [name, sjNo, idDate(sale.date)];
        if (delivery) {
          const link = docPdfUrl("suratjalan", delivery.id);
          if (link) headerDoc = { link, filename: `SuratJalan-${safeCode(sjNo)}.pdf` };
        }
      }
    }
  }

  const result = templateName
    ? await sendWhatsAppTemplate(to, templateName, params, "id", undefined, headerDoc)
    : await sendWhatsAppText(to, body);

  // Log the outbound message either way (sent or failed) so the thread is a
  // complete record.
  await prisma.whatsappMessage.create({
    data: {
      customerId: input.customerId,
      direction: "OUTBOUND",
      status: result.ok ? "SENT" : "FAILED",
      body,
      kind,
      templateName: templateName ?? undefined,
      waMessageId: result.ok ? result.messageId ?? undefined : undefined,
      error: result.ok ? undefined : result.message ?? result.reason,
      createdById: user.id,
    },
  });

  if (result.ok) return { ok: true, messageId: result.messageId };
  return result;
}

// Admin-only connectivity check. Confirms the active provider's credentials
// work end to end and surfaces the provider's real error message when they
// don't — useful for setup and for demonstrating the integration during review.
//
// - Twilio / Gupshup: sends a plain text body. On Twilio's sandbox this works
//   once the recipient has joined; on either, free-form text works inside the
//   24h customer-service window (no approved template required).
// - Meta: sends the always-approved `hello_world` template (no variables).
export async function sendWhatsAppTestAction(
  toPhone: string,
  phoneNumberIdOverride?: string
): Promise<
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "no_phone" | "api_error" | "not_authorized"; message?: string }
> {
  try {
    await requireRole(["ADMIN"]);
  } catch {
    return { ok: false, reason: "not_authorized" };
  }

  const to = waPhone(toPhone);
  if (!to) return { ok: false, reason: "no_phone" };

  if (whatsAppProvider() === "twilio" || whatsAppProvider() === "gupshup") {
    if (!isWhatsAppConfigured()) return { ok: false, reason: "not_configured" };
    return await sendWhatsAppText(
      to,
      "✅ Tes koneksi WhatsApp dari Ascendia ERP berhasil."
    );
  }

  const override = phoneNumberIdOverride?.trim() || undefined;
  // Meta needs a token always; the number may come from the override or env var.
  if (!process.env.WHATSAPP_TOKEN || !(override || process.env.WHATSAPP_PHONE_NUMBER_ID)) {
    return { ok: false, reason: "not_configured" };
  }
  return await sendWhatsAppTemplate(to, "hello_world", [], "en_US", override);
}
