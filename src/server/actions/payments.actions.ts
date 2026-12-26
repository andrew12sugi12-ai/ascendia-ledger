"use server";

import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { PAYMENTS_DIR } from "@/lib/uploads";
import {
  giroBounceSchema,
  giroClearSchema,
  paymentSchema,
  type GiroBounceInput,
  type GiroClearInput,
  type PaymentInput,
} from "@/lib/validation/payment";
import { mutate, requireAccounting } from "@/server/action";
import { UserError } from "@/server/errors";
import { sendPaymentConfirmation } from "@/server/services/notifications.service";
import * as payments from "@/server/services/payments.service";
import { checkUpload, storeUpload } from "@/server/uploads";

export async function recordPaymentAction(input: PaymentInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await payments.recordPayment({
      ...paymentSchema.parse(input),
      createdById: user.id,
    });
    // Anti-skimming control: the customer hears from us, over WhatsApp, what was
    // recorded. It runs once the payment is saved and can't undo or delay it.
    after(() => sendPaymentConfirmation(id));
    return { id };
  });
}

export async function clearGiroPaymentAction(id: string, input: GiroClearInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payments.clearGiroPayment(id, giroClearSchema.parse(input), user.id);
  });
}

export async function bounceGiroPaymentAction(id: string, input: GiroBounceInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payments.bounceGiroPayment(id, giroBounceSchema.parse(input), user.id);
  });
}

export async function deletePaymentAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await payments.deletePayment(id, user.id);
  });
}

export async function uploadPaymentAttachmentAction(form: FormData) {
  return mutate(async () => {
    await requireAccounting();
    const file = checkUpload(form.get("file"));
    const payment = await prisma.payment.findUnique({
      where: { id: String(form.get("paymentId")) },
      select: { id: true },
    });
    if (!payment) {
      throw new UserError(
        "This payment no longer exists. Reload the page.",
        "Pembayaran ini sudah tidak ada. Muat ulang halaman."
      );
    }
    const stored = await storeUpload(PAYMENTS_DIR, payment.id, file);
    await prisma.payment.update({
      where: { id: payment.id },
      data: {
        attachmentPath: stored.path,
        attachmentName: stored.name,
        attachmentType: stored.type,
      },
    });
  });
}
