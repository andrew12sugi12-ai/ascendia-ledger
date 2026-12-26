"use client";

import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { useAddressFilter } from "@/components/ui/address-filter";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { UploadButton } from "@/components/ui/upload-button";
import { useAction } from "@/components/use-action";
import { fill } from "@/lib/i18n/fill";
import { STATEMENT_TYPES, statementProblem } from "@/lib/upload-rules";
import { uploadStatementAction } from "@/server/actions/bank.actions";

const KEEP = { duration: Infinity, closeButton: true };

export function AccountFilter({ accounts, current }: { accounts: Option[]; current: string }) {
  const { dict } = useI18n();
  const account = useAddressFilter("account");
  return (
    <OptionSelect
      aria-label={dict.bank.account}
      className="sm:w-64"
      options={accounts}
      value={account.value || current}
      onValueChange={(id) => account.change(id, 0)}
    />
  );
}

export function StatementUpload({ accountId }: { accountId: string }) {
  const { dict } = useI18n();
  const t = dict.bank;
  const { go } = useAction();
  return (
    <UploadButton
      label={t.upload}
      hint={t.uploadHint}
      size="default"
      types={STATEMENT_TYPES}
      check={statementProblem}
      record={["accountId", accountId]}
      action={uploadStatementAction}
      onDone={({ added, repeated, skipped, wrongBalances, month }) => {
        toast.success(
          [fill(t.uploaded, { n: added }), repeated > 0 && fill(t.repeated, { n: repeated })]
            .filter(Boolean)
            .join(" ")
        );
        // Worth reading before trusting the result, so these stay until closed.
        if (skipped > 0) toast.warning(fill(t.skipped, { n: skipped }), KEEP);
        if (wrongBalances > 0) {
          toast.warning(fill(t.wrongBalances, { n: wrongBalances }), KEEP);
        }
        go(`/bank?account=${accountId}&month=${month}`);
      }}
    />
  );
}
