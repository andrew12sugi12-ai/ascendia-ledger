"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { paymentSchema, type PaymentInput } from "@/lib/validation/payment";
import {
  recordPayment,
  clearGiroPayment,
  bounceGiroPayment,
} from "@/server/services/payments.service";
import { deletePayment } from "@/server/services/deletions.service";
import { assertPeriodOpen } from "@/server/services/period.service";
import { sendPaymentConfirmation } from "@/server/services/notifications.service";

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Not authenticated");
  return session.user;
}

// The accountant (bookkeeper) and admin may fix payment mistakes by removing the
// payment and re-entering it. Bookkeepers are held to open periods.
async function requireAccountingStaff() {
  const user = await requireUser();
  if (user.role !== "ADMIN" && user.role !== "BOOKKEEPER") {
    throw new Error("Not authorized");
  }
  return user;
}

export async function recordPaymentAction(input: PaymentInput) {
  const user = await requireUser();
  const parsed = paymentSchema.parse(input);
  const payment = await recordPayment({ ...parsed, createdById: user.id });
  // Anti-skimming control: auto-confirm customer receipts to the customer over
  // WhatsApp. Runs AFTER the payment commits and never throws, so a messaging
  // problem can't affect the recorded payment. Inert until a payment template
  // is configured.
  await sendPaymentConfirmation(payment.id);
  revalidatePath("/payments");
  revalidatePath("/customers");
  revalidatePath("/suppliers");
  revalidatePath("/journal-entries");
  revalidatePath("/dashboard");
  return { id: payment.id };
}

function revalidatePayments() {
  revalidatePath("/payments");
  revalidatePath("/customers");
  revalidatePath("/journal-entries");
  revalidatePath("/dashboard");
}

export async function clearGiroPaymentAction(id: string) {
  const user = await requireUser();
  await clearGiroPayment(id, user.id);
  revalidatePayments();
}

export async function bounceGiroPaymentAction(id: string, reason: string) {
  const user = await requireUser();
  await bounceGiroPayment(id, reason, user.id);
  revalidatePayments();
}

// Delete a payment (reverses its journal entries). Admin or bookkeeper. Throws on
// failure so ConfirmDeleteButton surfaces the reason.
export async function deletePaymentAction(id: string): Promise<void> {
  const user = await requireAccountingStaff();
  if (user.role !== "ADMIN") {
    const payment = await prisma.payment.findUnique({
      where: { id },
      select: { date: true },
    });
    if (!payment) throw new Error("Payment not found");
    await assertPeriodOpen(payment.date, user.id);
  }
  await deletePayment(id, user.id);
  revalidatePayments();
}

export async function uploadPaymentAttachmentAction(formData: FormData) {
  await requireUser();
  const { default: path } = await import("path");
  const fs = await import("fs/promises");
  const { PAYMENTS_DIR, ALLOWED_TYPES, MAX_BYTES, ensureDir } = await import("@/lib/uploads");
  const { prisma } = await import("@/lib/prisma");

  const paymentId = String(formData.get("paymentId") ?? "");
  const file = formData.get("file");
  if (!paymentId || !(file instanceof File)) throw new Error("No file provided");
  if (!ALLOWED_TYPES.includes(file.type)) throw new Error("Only JPG, PNG, WEBP or PDF allowed");
  if (file.size > MAX_BYTES) throw new Error("File must be 5MB or smaller");

  await ensureDir(PAYMENTS_DIR);
  const ext = (path.extname(file.name) || "").slice(0, 10);
  const stored = `${paymentId}${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(path.join(PAYMENTS_DIR, stored), buffer);

  await prisma.payment.update({
    where: { id: paymentId },
    data: { attachmentPath: stored, attachmentName: file.name, attachmentType: file.type },
  });
  revalidatePath("/payments");
}
