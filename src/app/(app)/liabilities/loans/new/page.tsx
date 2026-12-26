import { BackLink } from "@/components/back-link";
import { LoanForm } from "@/components/loans/loan-form";
import { getDict } from "@/lib/i18n/server";
import {
  accountOption,
  isCashBank,
  isOtherDebt,
  listActiveAccounts,
} from "@/server/services/accounts.service";

export default async function NewLoanPage() {
  const [dict, accounts] = await Promise.all([getDict(), listActiveAccounts()]);
  const t = dict.loans;
  const idOf = (code: string) => accounts.find((a) => a.code === code)?.id ?? "";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <BackLink href="/liabilities/loans">{t.backToLoans}</BackLink>
        <h1 className="text-2xl font-semibold tracking-tight">{t.newLoan}</h1>
      </div>
      <LoanForm
        loanAccounts={accounts.filter(isOtherDebt).map(accountOption)}
        cashBankAccounts={accounts.filter(isCashBank).map(accountOption)}
        expenseAccounts={accounts.filter((a) => a.type === "EXPENSE").map(accountOption)}
        loanAccountId={idOf("2100")}
        interestAccountId={idOf("6080")}
      />
    </div>
  );
}
