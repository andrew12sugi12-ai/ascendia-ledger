import { FixedAssetForm } from "@/components/assets/fixed-asset-form";
import { BackLink } from "@/components/back-link";
import { getDict } from "@/lib/i18n/server";
import {
  accountOption,
  isCashBank,
  isOtherDebt,
  listActiveAccounts,
} from "@/server/services/accounts.service";

export default async function NewAssetPage() {
  const [dict, accounts] = await Promise.all([getDict(), listActiveAccounts()]);
  const t = dict.assets;
  const idOf = (code: string) => accounts.find((a) => a.code === code)?.id ?? "";
  // Accumulated depreciation is an asset account that grows on the credit side.
  const assets = accounts.filter((a) => a.type === "ASSET" && a.isLongTerm);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <BackLink href="/assets">{t.backToAssets}</BackLink>
        <h1 className="text-2xl font-semibold tracking-tight">{t.newAsset}</h1>
      </div>
      <FixedAssetForm
        assetAccounts={assets.filter((a) => a.normalBalance === "DEBIT").map(accountOption)}
        accumulatedAccounts={assets.filter((a) => a.normalBalance === "CREDIT").map(accountOption)}
        expenseAccounts={accounts.filter((a) => a.type === "EXPENSE").map(accountOption)}
        fundingAccounts={accounts.filter((a) => isCashBank(a) || isOtherDebt(a)).map(accountOption)}
        usual={{
          assetAccountId: idOf("1500"),
          accumulatedAccountId: idOf("1510"),
          expenseAccountId: idOf("6090"),
        }}
      />
    </div>
  );
}
