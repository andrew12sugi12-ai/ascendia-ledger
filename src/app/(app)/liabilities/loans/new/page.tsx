import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listActiveAccounts } from "@/server/services/accounts.service";
import { LoanForm } from "@/components/loans/loan-form";

export default async function NewLoanPage() {
  const dict = await getDict();
  const t = dict.loans;
  const session = await auth();
  const role = session?.user.role;
  if (role !== "ADMIN" && role !== "BOOKKEEPER") redirect("/liabilities/loans");

  const accounts = await listActiveAccounts();
  const pick = (a: { id: string; code: string; name: string }) => ({ id: a.id, code: a.code, name: a.name });
  const liabilityAccounts = accounts.filter((a) => a.type === "LIABILITY").map(pick);
  const cashBankAccounts = accounts.filter((a) => a.type === "ASSET" && a.code.startsWith("10")).map(pick);
  const expenseAccounts = accounts.filter((a) => a.type === "EXPENSE").map(pick);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/liabilities/loans" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {t.backToLoans}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t.newLoan}</h1>
      </div>
      <LoanForm
        liabilityAccounts={liabilityAccounts}
        cashBankAccounts={cashBankAccounts}
        expenseAccounts={expenseAccounts}
        defaultLoanAccountId={liabilityAccounts.find((a) => a.code === "2100")?.id}
        defaultInterestAccountId={expenseAccounts.find((a) => a.code === "6080")?.id}
      />
    </div>
  );
}
