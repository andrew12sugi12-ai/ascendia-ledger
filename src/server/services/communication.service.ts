import { prisma } from "@/lib/prisma";
import {
  DeliveryNoteStatus,
  type MessageDirection,
  type MessageStatus,
  type Prisma,
} from "@/generated/prisma";
import { waPhone } from "@/lib/phone";
import { dueDateOf, isOnCredit, POSTED } from "@/server/sale-status";

export type ConversationMessage = {
  id: string;
  direction: MessageDirection;
  status: MessageStatus;
  body: string;
  createdAt: Date;
};

/** The latest messages with one customer, in chat order: the newest at the bottom. */
export async function getConversation(customerId: string, take = 100): Promise<ConversationMessage[]> {
  const newestFirst = await prisma.whatsappMessage.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, direction: true, status: true, body: true, createdAt: true },
  });
  return newestFirst.reverse();
}

// Match an incoming WhatsApp phone number to a customer. Compares on the
// normalized international form so "0812…", "+62 812…" and "62812…" all match.
export async function findCustomerByPhone(fromPhone: string) {
  const target = waPhone(fromPhone);
  if (!target) return null;
  const customers = await prisma.customer.findMany({
    where: { phone: { not: null } },
    select: { id: true, phone: true },
  });
  return customers.find((c) => waPhone(c.phone) === target) ?? null;
}

/** What a message about an invoice or a surat jalan needs to know. */
const DOCUMENT_SELECT = {
  id: true,
  reference: true,
  date: true,
  dueDate: true,
  totalAmount: true,
  ppnAmount: true,
  paymentAccount: { select: { code: true } },
  customer: { select: { id: true, name: true, phone: true, termDays: true } },
  deliveryNotes: {
    where: { status: { not: DeliveryNoteStatus.CANCELLED } },
    select: { id: true, number: true, date: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.SaleSelect;

function toDocument(sale: Prisma.SaleGetPayload<{ select: typeof DOCUMENT_SELECT }>) {
  return {
    saleId: sale.id,
    invoiceNo: sale.reference || sale.id.slice(0, 8).toUpperCase(),
    date: sale.date,
    /** Null when it was paid on the spot. */
    dueDate: dueDateOf(sale),
    /** What the customer owes for it, PPN included. */
    amount: Number(sale.totalAmount) + Number(sale.ppnAmount),
    isCredit: isOnCredit(sale),
    delivery: sale.deliveryNotes[0] ?? null,
    customer: sale.customer,
  };
}

export type CustomerDoc = Omit<ReturnType<typeof toDocument>, "customer">;

// A customer's recent posted sales, for picking an invoice or surat jalan to
// send. Orders waiting for approval or rejected have no invoice to send.
export async function getCustomerDocuments(customerId: string, take = 12): Promise<CustomerDoc[]> {
  const sales = await prisma.sale.findMany({
    where: { customerId, status: { in: POSTED } },
    orderBy: { date: "desc" },
    take,
    select: DOCUMENT_SELECT,
  });
  return sales.map(toDocument);
}

/** One posted sale, as the messages about it describe it. */
export async function getSaleDocument(saleId: string) {
  const sale = await prisma.sale.findFirst({
    where: { id: saleId, status: { in: POSTED } },
    select: DOCUMENT_SELECT,
  });
  return sale && toDocument(sale);
}
