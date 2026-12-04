import { NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { findCustomerByPhone } from "@/server/services/communication.service";
import type { MessageStatus } from "@/generated/prisma";

// WhatsApp Cloud API webhook. The owner registers this URL + a verify token in
// the Meta app dashboard (Webhooks → whatsapp_business_account → messages).
// Must be publicly reachable — use the live site (erp.ascendiaagniperkasa.com),
// not localhost.

// GET: Meta's one-time verification handshake.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");
  if (mode === "subscribe" && token && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return new NextResponse(challenge ?? "", { status: 200 });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

const STATUS_MAP: Record<string, MessageStatus> = {
  sent: "SENT",
  delivered: "DELIVERED",
  read: "READ",
  failed: "FAILED",
};

// POST: incoming messages and delivery-status updates.
export async function POST(req: Request) {
  const raw = await req.text();

  // Optional signature check (set WHATSAPP_APP_SECRET to enable). Rejects
  // forged calls; skipped if no secret is configured.
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (secret) {
    const sig = req.headers.get("x-hub-signature-256") ?? "";
    const expected = "sha256=" + crypto.createHmac("sha256", secret).update(raw).digest("hex");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return new NextResponse("Invalid signature", { status: 401 });
    }
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    const entries = (payload as { entry?: unknown[] }).entry ?? [];
    for (const entry of entries) {
      const changes = (entry as { changes?: unknown[] }).changes ?? [];
      for (const change of changes) {
        const value = (change as { value?: Record<string, unknown> }).value ?? {};

        // Inbound customer messages.
        const messages = (value.messages as Record<string, unknown>[] | undefined) ?? [];
        for (const m of messages) {
          const from = String(m.from ?? "");
          const waId = m.id ? String(m.id) : null;
          const type = String(m.type ?? "");
          const text =
            type === "text"
              ? String((m.text as { body?: string } | undefined)?.body ?? "")
              : `[${type}]`;
          if (!from) continue;

          const customer = await findCustomerByPhone(from);
          if (!customer) continue; // unknown sender — ignore
          if (waId) {
            const exists = await prisma.whatsappMessage.findUnique({ where: { waMessageId: waId } });
            if (exists) continue; // dedupe redelivered webhooks
          }
          await prisma.whatsappMessage.create({
            data: {
              customerId: customer.id,
              direction: "INBOUND",
              status: "RECEIVED",
              body: text,
              kind: "reply",
              waMessageId: waId ?? undefined,
            },
          });
        }

        // Delivery / read status updates for our outbound messages.
        const statuses = (value.statuses as Record<string, unknown>[] | undefined) ?? [];
        for (const s of statuses) {
          const waId = s.id ? String(s.id) : null;
          const mapped = STATUS_MAP[String(s.status ?? "")];
          if (!waId || !mapped) continue;
          await prisma.whatsappMessage
            .update({ where: { waMessageId: waId }, data: { status: mapped } })
            .catch(() => null); // status for a message we didn't log — ignore
        }
      }
    }
  } catch {
    // Never 500 back to Meta — it would retry forever. Swallow and ack.
  }

  return NextResponse.json({ ok: true });
}
