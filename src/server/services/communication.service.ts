import { prisma } from "@/lib/prisma";
import { SaleStatus, type MessageDirection, type MessageStatus } from "@/generated/prisma";
import { waPhone } from "@/lib/phone";

const AR_ACCOUNT_CODE = "1100";

export type ConversationMessage = {
  id: string;
  direction: MessageDirection;
  status: MessageStatus;
  body: string;
  createdAt: Date;
};

// The message thread with one customer, oldest first (chat order).
export async function getConversation(customerId: string, take = 100): Promise<ConversationMessage[]> {
  const rows = await prisma.whatsappMessage.findMany({
    where: { customerId },
    orderBy: { createdAt: "asc" },
    take,
    select: { id: true, direction: true, status: true, body: true, createdAt: true },
  });
  return rows;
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

export type CustomerDoc = {
  saleId: string;
  invoiceNo: string; // reference, else short id
  date: Date;
  dueDate: Date | null; // credit-term due date, if any
  amount: number; // total incl. PPN — what the customer owes
  isCredit: boolean; // billed to AR (tempo) vs cash
  deliveryNo: string | null; // surat jalan number if one exists
};

// A customer's recent posted sales, for picking an invoice or surat jalan to
// reference in a message. Pending drafts are excluded (nothing to send yet).
export async function getCustomerDocuments(customerId: string, take = 12): Promise<CustomerDoc[]> {
  const sales = await prisma.sale.findMany({
    where: { customerId, status: { not: SaleStatus.PENDING } },
    orderBy: { date: "desc" },
    take,
    select: {
      id: true,
      reference: true,
      date: true,
      dueDate: true,
      totalAmount: true,
      ppnAmount: true,
      paymentAccount: { select: { code: true } },
      deliveryNotes: { select: { number: true }, orderBy: { date: "desc" }, take: 1 },
    },
  });

  return sales.map((s) => ({
    saleId: s.id,
    invoiceNo: s.reference || s.id.slice(0, 8).toUpperCase(),
    date: s.date,
    dueDate: s.dueDate ?? null,
    amount: Number(s.totalAmount) + Number(s.ppnAmount),
    isCredit: s.paymentAccount.code === AR_ACCOUNT_CODE,
    deliveryNo: s.deliveryNotes[0]?.number ?? null,
  }));
}
