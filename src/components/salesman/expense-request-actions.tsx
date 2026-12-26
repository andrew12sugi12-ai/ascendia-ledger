"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { ReasonDialog } from "@/components/ui/reason-dialog";
import { useAction } from "@/components/use-action";
import {
  approveExpenseRequestAction,
  rejectExpenseRequestAction,
  requestMoreProofAction,
} from "@/server/actions/expense-requests.actions";

export function ExpenseRequestActions({
  id,
  requestedAmount,
  accounts,
}: {
  id: string;
  requestedAmount: number;
  accounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.expenseReq;
  const { run, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(requestedAmount);
  const [accountId, setAccountId] = useState("");
  const field = useId();

  const approve = () =>
    run(
      () => approveExpenseRequestAction(id, accountId, amount),
      () => {
        toast.success(t.approved);
        setOpen(false);
      }
    );

  return (
    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
      <ReasonDialog
        button={t.askProof}
        label={t.noteToSalesman}
        placeholder={t.notePlaceholder}
        confirmLabel={t.sendBack}
        done={t.moreProofSent}
        action={(note) => requestMoreProofAction(id, note)}
      />
      <ReasonDialog
        button={t.reject}
        title={t.confirmReject}
        label={t.rejectReason}
        done={t.rejected}
        destructive
        action={(reason) => rejectExpenseRequestAction(id, reason)}
      />
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={<Button size="sm" />}>{t.approve}</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.approveTitle}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor={`${field}-amount`}>{t.approvedAmount}</Label>
              <CurrencyInput
                id={`${field}-amount`}
                value={amount}
                onValueChange={(v) => setAmount(v ?? 0)}
              />
              <p className="text-xs text-muted-foreground">{t.partialHint}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${field}-account`}>{t.paidFrom}</Label>
              <OptionSelect
                id={`${field}-account`}
                options={accounts}
                placeholder={t.selectAccount}
                value={accountId}
                onValueChange={setAccountId}
              />
            </div>
            <Button onClick={approve} disabled={busy || !accountId || !amount} className="w-full">
              {busy ? dict.common.saving : t.confirmApprove}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
