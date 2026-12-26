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

// What WhatsApp reports, and the statuses it may follow. The reports can arrive
// in the wrong order, and a message that was read must not go back to delivered.
const STATUS_AFTER: Record<string, { status: MessageStatus; from: MessageStatus[] }> = {
  delivered: { status: "DELIVERED", from: ["SENT"] },
  read: { status: "READ", from: ["SENT", "DELIVERED"] },
  failed: { status: "FAILED", from: ["SENT"] },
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

        // Sender display names WhatsApp includes alongside the messages, so an
        // auto-created contact gets a real name instead of just a number.
        const contacts = (value.contacts as Record<string, unknown>[] | undefined) ?? [];
        const nameByWaId = new Map<string, string>();
        for (const c of contacts) {
          const cid = c.wa_id ? String(c.wa_id) : "";
          const nm = (c.profile as { name?: string } | undefined)?.name;
          if (cid && nm) nameByWaId.set(cid, nm);
        }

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

          // Match to a saved customer, or auto-create a contact for an unknown
          // number so new leads / walk-ins who message us still appear in the
          // Komunikasi inbox instead of being silently dropped.
          const existing = await findCustomerByPhone(from);
          let customerId: string;
          if (existing) {
            customerId = existing.id;
          } else {
            const created = await prisma.customer.create({
              data: { name: nameByWaId.get(from) || from, phone: from },
              select: { id: true },
            });
            customerId = created.id;
          }

          if (waId) {
            const exists = await prisma.whatsappMessage.findUnique({ where: { waMessageId: waId } });
            if (exists) continue; // dedupe redelivered webhooks
          }
          await prisma.whatsappMessage.create({
            data: {
              customerId,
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
          const next = STATUS_AFTER[String(s.status ?? "")];
          if (!waId || !next) continue;
          await prisma.whatsappMessage.updateMany({
            where: { waMessageId: waId, status: { in: next.from } },
            data: { status: next.status },
          });
        }
      }
    }
  } catch (err) {
    // Never 500 back to Meta — it would retry forever. Log it and ack.
    console.error("WhatsApp webhook", err);
  }

  return NextResponse.json({ ok: true });
}
