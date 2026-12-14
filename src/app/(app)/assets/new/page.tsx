import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listActiveAccounts } from "@/server/services/accounts.service";
import { FixedAssetForm } from "@/components/assets/fixed-asset-form";

export default async function NewAssetPage() {
  const dict = await getDict();
  const t = dict.assets;
  const session = await auth();
  const role = session?.user.role;
  if (role !== "ADMIN" && role !== "BOOKKEEPER") redirect("/assets");

  const accounts = await listActiveAccounts();
  const pick = (a: { id: string; code: string; name: string }) => ({ id: a.id, code: a.code, name: a.name });

  // Asset cost accounts: long-term debit-normal assets (e.g. 1500 Aset Tetap).
  const assetAccounts = accounts.filter((a) => a.type === "ASSET" && a.isLongTerm && a.normalBalance === "DEBIT").map(pick);
  // Accumulated depreciation: long-term credit-normal asset (contra), e.g. 1510.
  const accumulatedAccounts = accounts.filter((a) => a.type === "ASSET" && a.normalBalance === "CREDIT").map(pick);
  const expenseAccounts = accounts.filter((a) => a.type === "EXPENSE").map(pick);
  // Funding: cash/bank or any liability (e.g. paid from bank, or on credit).
  const fundingAccounts = accounts
    .filter((a) => (a.type === "ASSET" && a.code.startsWith("10")) || a.type === "LIABILITY")
    .map(pick);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <Link href="/assets" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {t.backToAssets}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t.newAsset}</h1>
      </div>
      <FixedAssetForm
        assetAccounts={assetAccounts}
        accumulatedAccounts={accumulatedAccounts}
        expenseAccounts={expenseAccounts}
        fundingAccounts={fundingAccounts}
        defaultAssetAccountId={assetAccounts.find((a) => a.code === "1500")?.id}
        defaultAccumulatedAccountId={accumulatedAccounts.find((a) => a.code === "1510")?.id}
        defaultExpenseAccountId={expenseAccounts.find((a) => a.code === "6090")?.id}
      />
    </div>
  );
}
