"use client";

import { Paperclip } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { buttonVariants } from "@/components/ui/button";
import { UploadButton } from "@/components/ui/upload-button";
import { uploadPaymentAttachmentAction } from "@/server/actions/payments.actions";

export function AttachmentCell({
  paymentId,
  hasAttachment,
}: {
  paymentId: string;
  hasAttachment: boolean;
}) {
  const t = useI18n().dict.payments;
  if (!hasAttachment) {
    return (
      <UploadButton
        label={t.uploadProof}
        onDone={() => toast.success(t.proofUploaded)}
        record={["paymentId", paymentId]}
        action={uploadPaymentAttachmentAction}
      />
    );
  }
  return (
    <a
      href={`/api/attachments/payments/${paymentId}`}
      target="_blank"
      rel="noopener noreferrer"
      className={buttonVariants({ variant: "outline", size: "xs" })}
    >
      <Paperclip />
      {t.viewProof}
    </a>
  );
}
