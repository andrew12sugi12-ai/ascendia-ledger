"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { ReasonDialog } from "@/components/ui/reason-dialog";
import { useAction } from "@/components/use-action";
import { approveOrderAction, rejectOrderAction } from "@/server/actions/orders.actions";

export function ApprovalActions({ saleId }: { saleId: string }) {
  const { dict } = useI18n();
  const t = dict.approvals;
  const { run, busy } = useAction();
  const [approved, setApproved] = useState(false);

  return (
    <div className="flex items-center justify-end gap-2">
      <ReasonDialog
        button={t.reject}
        title={t.confirmReject}
        label={t.rejectReason}
        done={t.rejected}
        destructive
        action={(reason) => rejectOrderAction(saleId, reason)}
      />
      <Button
        size="sm"
        disabled={busy || approved}
        onClick={() =>
          run(
            () => approveOrderAction(saleId),
            () => {
              setApproved(true);
              toast.success(t.approved);
            }
          )
        }
      >
        {busy ? dict.common.saving : t.approve}
      </Button>
    </div>
  );
}
