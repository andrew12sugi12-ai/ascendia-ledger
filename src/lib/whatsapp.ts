// WhatsApp send layer. This is the single point everything routes through, so
// turning on real sending — and switching providers — is a config change (set
// the env vars), not a code change.
//
// Two providers are supported, chosen by WHATSAPP_PROVIDER ("meta" default, or
// "twilio"):
//
//   Meta Cloud API (WHATSAPP_PROVIDER=meta, the default):
//     WHATSAPP_TOKEN            — permanent access token
//     WHATSAPP_PHONE_NUMBER_ID  — the sending number's phone_number_id
//
//   Twilio (WHATSAPP_PROVIDER=twilio):
//     TWILIO_ACCOUNT_SID        — Account SID (ACxx…)
//     TWILIO_AUTH_TOKEN         — Auth Token
//     TWILIO_WHATSAPP_FROM      — sender, e.g. "whatsapp:+14155238886" (sandbox)
//                                 or your approved number "whatsapp:+62…"
//     For templates, the WHATSAPP_TEMPLATE_* vars hold Twilio Content SIDs
//     (HXxx… ) instead of Meta template names.
//
//   Gupshup (WHATSAPP_PROVIDER=gupshup):
//     GUPSHUP_API_KEY           — API key (Gupshup dashboard → API key)
//     GUPSHUP_SOURCE            — source WhatsApp number in digits, e.g. 91xxxxxxxxxx
//     GUPSHUP_APP_NAME          — the Gupshup app name (sent as src.name)
//     For templates, the WHATSAPP_TEMPLATE_* vars hold Gupshup template IDs.
//
// Until the active provider's vars are set, isWhatsAppConfigured() is false and
// the app falls back to manual send (copy / wa.me link).

const GRAPH_VERSION = "v25.0";
const GUPSHUP_BASE = "https://api.gupshup.io/wa/api/v1";

export type WhatsAppProvider = "meta" | "twilio" | "gupshup";

export function whatsAppProvider(): WhatsAppProvider {
  const p = (process.env.WHATSAPP_PROVIDER || "meta").toLowerCase();
  if (p === "twilio") return "twilio";
  if (p === "gupshup") return "gupshup";
  return "meta";
}

function isMetaConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
      process.env.TWILIO_AUTH_TOKEN &&
      process.env.TWILIO_WHATSAPP_FROM
  );
}

export function isGupshupConfigured(): boolean {
  return Boolean(
    process.env.GUPSHUP_API_KEY &&
      process.env.GUPSHUP_SOURCE &&
      process.env.GUPSHUP_APP_NAME
  );
}

// True when the ACTIVE provider has everything it needs to send.
export function isWhatsAppConfigured(): boolean {
  switch (whatsAppProvider()) {
    case "twilio":
      return isTwilioConfigured();
    case "gupshup":
      return isGupshupConfigured();
    default:
      return isMetaConfigured();
  }
}

export type WhatsAppSendResult =
  | { ok: true; messageId: string | null }
  | { ok: false; reason: "not_configured" | "no_phone" | "api_error"; message?: string };

// --- Twilio helpers -------------------------------------------------------

// Twilio wants the sender/recipient as "whatsapp:+E.164". waPhone() gives bare
// digits like "6287787184081", so add "+" and the channel prefix as needed.
function twilioFrom(): string {
  const f = (process.env.TWILIO_WHATSAPP_FROM || "").trim();
  return f.startsWith("whatsapp:") ? f : `whatsapp:${f.startsWith("+") ? f : `+${f}`}`;
}

function twilioTo(phone: string): string {
  let p = phone.trim();
  if (p.startsWith("whatsapp:")) return p;
  if (!p.startsWith("+")) p = `+${p}`;
  return `whatsapp:${p}`;
}

async function sendTwilio(params: Record<string, string>): Promise<WhatsAppSendResult> {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token || !process.env.TWILIO_WHATSAPP_FROM) {
    return { ok: false, reason: "not_configured" };
  }
  try {
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(params).toString(),
      }
    );
    const json = (await res.json().catch(() => null)) as {
      sid?: string;
      message?: string;
      code?: number;
    } | null;
    if (!res.ok) {
      const msg = json?.message
        ? `${json.message}${json.code ? ` (Twilio ${json.code})` : ""}`
        : `HTTP ${res.status}`;
      return { ok: false, reason: "api_error", message: msg };
    }
    return { ok: true, messageId: json?.sid ?? null };
  } catch (e) {
    return { ok: false, reason: "api_error", message: e instanceof Error ? e.message : "fetch failed" };
  }
}

// --- Gupshup helpers ------------------------------------------------------

// Gupshup wants the destination as bare international digits (no "+"), which is
// exactly what waPhone() produces (e.g. "6287787184081"). `extra` carries the
// per-call fields: `message` (JSON) for text, or `template` (JSON) for a
// template send.
async function sendGupshup(
  path: string,
  extra: Record<string, string>
): Promise<WhatsAppSendResult> {
  const apiKey = process.env.GUPSHUP_API_KEY;
  const source = process.env.GUPSHUP_SOURCE;
  const appName = process.env.GUPSHUP_APP_NAME;
  if (!apiKey || !source || !appName) return { ok: false, reason: "not_configured" };

  try {
    const body = new URLSearchParams({
      channel: "whatsapp",
      source,
      "src.name": appName,
      ...extra,
    });
    const res = await fetch(`${GUPSHUP_BASE}${path}`, {
      method: "POST",
      headers: {
        apikey: apiKey,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    const json = (await res.json().catch(() => null)) as {
      status?: string;
      messageId?: string;
      message?: string;
    } | null;
    // Gupshup returns 200/202 with status "submitted" (or "success") on accept;
    // on failure it returns a non-2xx and/or a status/message describing it.
    const accepted =
      res.ok && (!json?.status || json.status === "submitted" || json.status === "success");
    if (!accepted) {
      const msg =
        json?.message ?? (json?.status ? `status: ${json.status}` : `HTTP ${res.status}`);
      return { ok: false, reason: "api_error", message: msg };
    }
    return { ok: true, messageId: json?.messageId ?? null };
  } catch (e) {
    return { ok: false, reason: "api_error", message: e instanceof Error ? e.message : "fetch failed" };
  }
}

// Send a plain text message. Note: the Cloud API only allows free-form text
// inside a 24h customer-service window; first-contact / reminders outside that
// window require a pre-approved template (to be added when templates exist).
export async function sendWhatsAppText(
  toPhone: string | null,
  body: string
): Promise<WhatsAppSendResult> {
  if (!toPhone) return { ok: false, reason: "no_phone" };

  if (whatsAppProvider() === "twilio") {
    if (!isTwilioConfigured()) return { ok: false, reason: "not_configured" };
    return sendTwilio({ From: twilioFrom(), To: twilioTo(toPhone), Body: body });
  }

  if (whatsAppProvider() === "gupshup") {
    if (!isGupshupConfigured()) return { ok: false, reason: "not_configured" };
    return sendGupshup("/msg", {
      destination: toPhone,
      message: JSON.stringify({ type: "text", text: body }),
    });
  }

  if (!isMetaConfigured()) return { ok: false, reason: "not_configured" };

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
  fromPhoneNumberId?: string,
  // When the template was created with a DOCUMENT header, pass a public https
  // link to the PDF (e.g. a signed /api/doc/... link) to attach it. Meta only;
  // ignored by the Twilio/Gupshup fallbacks.
  headerDocument?: { link: string; filename?: string }
): Promise<WhatsAppSendResult> {
  if (!toPhone) return { ok: false, reason: "no_phone" };

  if (whatsAppProvider() === "twilio") {
    // On Twilio, `templateName` is a Content SID (HX…). Body params map to
    // ContentVariables keyed "1","2",… in order. (fromPhoneNumberId is a Meta
    // concept and is ignored here.)
    if (!isTwilioConfigured()) return { ok: false, reason: "not_configured" };
    const params: Record<string, string> = {
      From: twilioFrom(),
      To: twilioTo(toPhone),
      ContentSid: templateName,
    };
    if (bodyParams.length) {
      params.ContentVariables = JSON.stringify(
        Object.fromEntries(bodyParams.map((v, i) => [String(i + 1), v]))
      );
    }
    return sendTwilio(params);
  }

  if (whatsAppProvider() === "gupshup") {
    // On Gupshup, `templateName` is a template ID; params fill the template's
    // placeholders in order. (fromPhoneNumberId is a Meta concept, ignored.)
    if (!isGupshupConfigured()) return { ok: false, reason: "not_configured" };
    return sendGupshup("/template/msg", {
      destination: toPhone,
      template: JSON.stringify({ id: templateName, params: bodyParams }),
    });
  }

  // fromPhoneNumberId lets a caller (e.g. the admin connectivity test) override
  // the configured number without changing env vars.
  const phoneId = fromPhoneNumberId || process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!process.env.WHATSAPP_TOKEN || !phoneId) return { ok: false, reason: "not_configured" };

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
            components: [
              ...(headerDocument
                ? [
                    {
                      type: "header",
                      parameters: [
                        {
                          type: "document",
                          document: {
                            link: headerDocument.link,
                            ...(headerDocument.filename
                              ? { filename: headerDocument.filename }
                              : {}),
                          },
                        },
                      ],
                    },
                  ]
                : []),
              ...(bodyParams.length
                ? [
                    {
                      type: "body",
                      parameters: bodyParams.map((text) => ({ type: "text", text })),
                    },
                  ]
                : []),
            ],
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
