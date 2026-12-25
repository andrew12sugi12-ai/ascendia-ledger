// WhatsApp Cloud API send layer. This is the single point everything routes
// through, so turning on real sending is a config change (set the env vars),
// not a code change.
//
// To go live, the owner provisions a Meta WhatsApp Business (Cloud API) number
// and sets these env vars:
//   WHATSAPP_TOKEN            — permanent access token
//   WHATSAPP_PHONE_NUMBER_ID  — the sending number's phone_number_id
// Until both are set, isWhatsAppConfigured() is false and the app falls back to
// manual send (copy / wa.me link).

const GRAPH_VERSION = "v25.0";

export function isWhatsAppConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export type WhatsAppSendResult =
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "no_phone" | "api_error"; message?: string };

// Send a plain text message. Note: the Cloud API only allows free-form text
// inside a 24h customer-service window; first-contact / reminders outside that
// window require a pre-approved template (to be added when templates exist).
export async function sendWhatsAppText(
  toPhone: string | null,
  body: string
): Promise<WhatsAppSendResult> {
  if (!isWhatsAppConfigured()) return { ok: false, reason: "not_configured" };
  if (!toPhone) return { ok: false, reason: "no_phone" };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: toPhone,
          type: "text",
          text: { body, preview_url: false },
        }),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      messages?: { id: string }[];
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      return { ok: false, reason: "api_error", message: json?.error?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, messageId: json?.messages?.[0]?.id ?? null };
  } catch (e) {
    return { ok: false, reason: "api_error", message: e instanceof Error ? e.message : "fetch failed" };
  }
}

// Send an approved template message. Required when messaging a customer OUTSIDE
// the 24h customer-service window (i.e. any proactive reminder/invoice). The
// template must already be approved in Meta. `bodyParams` fill the body's
// {{1}}, {{2}}… in order — the simplest workable shape is a template whose body
// is a greeting plus a single {{1}} that carries the whole composed message.
export async function sendWhatsAppTemplate(
  toPhone: string | null,
  templateName: string,
  bodyParams: string[],
  languageCode = "id",
  fromPhoneNumberId?: string
): Promise<WhatsAppSendResult> {
  // fromPhoneNumberId lets a caller (e.g. the admin connectivity test) override
  // the configured number without changing env vars.
  const phoneId = fromPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!process.env.WHATSAPP_TOKEN || !phoneId) return { ok: false, reason: "not_configured" };
  if (!toPhone) return { ok: false, reason: "no_phone" };

  try {
    const res = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: toPhone,
          type: "template",
          template: {
            name: templateName,
            language: { code: languageCode },
            components: bodyParams.length
              ? [
                  {
                    type: "body",
                    parameters: bodyParams.map((text) => ({ type: "text", text })),
                  },
                ]
              : [],
          },
        }),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      messages?: { id: string }[];
      error?: { message?: string };
    } | null;
    if (!res.ok) {
      return { ok: false, reason: "api_error", message: json?.error?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, messageId: json?.messages?.[0]?.id ?? null };
  } catch (e) {
    return { ok: false, reason: "api_error", message: e instanceof Error ? e.message : "fetch failed" };
  }
}

// The template name configured for a given message kind, if any. Owner sets
// these env vars to the names of their Meta-approved templates; until then the
// app sends plain text (which only works inside the 24h window).
export function templateNameForKind(kind: string): string | null {
  const map: Record<string, string | undefined> = {
    reminder: process.env.WHATSAPP_TEMPLATE_REMINDER,
    invoice: process.env.WHATSAPP_TEMPLATE_INVOICE,
    suratJalan: process.env.WHATSAPP_TEMPLATE_SURATJALAN,
    payment: process.env.WHATSAPP_TEMPLATE_PAYMENT,
  };
  return map[kind] ?? null;
}
