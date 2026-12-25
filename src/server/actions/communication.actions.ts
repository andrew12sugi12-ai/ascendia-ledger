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
} from "@/lib/whatsapp";
import { waPhone } from "@/lib/phone";

const ROLES = ["ADMIN", "BOOKKEEPER", "SALESMAN"];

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
export async function sendWhatsAppMessageAction(input: {
  customerId: string;
  message: string;
  kind?: string;
}): Promise<
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "no_phone" | "api_error" | "not_authorized"; message?: string }
> {
  let user;
  try {
    user = await requireRole(ROLES);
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
  const result = templateName
    ? await sendWhatsAppTemplate(to, templateName, [body])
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

// Admin-only connectivity check: send the always-approved `hello_world`
// template (no variables) to a number. Confirms the Cloud API token + number
// work end to end, and surfaces Meta's real error message when it doesn't —
// useful for setup and for demonstrating the integration during Meta review.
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

  const override = phoneNumberIdOverride?.trim() || undefined;
  // Needs a token always; the number may come from the override or the env var.
  if (!process.env.WHATSAPP_TOKEN || !(override || process.env.WHATSAPP_PHONE_NUMBER_ID)) {
    return { ok: false, reason: "not_configured" };
  }
  const to = waPhone(toPhone);
  if (!to) return { ok: false, reason: "no_phone" };

  const result = await sendWhatsAppTemplate(to, "hello_world", [], "en_US", override);
  if (result.ok) return { ok: true, messageId: result.messageId };
  return result;
}
