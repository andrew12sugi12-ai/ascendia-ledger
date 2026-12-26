"use client";

import { useWatch } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import {
  CountField,
  DateField,
  MoneyField,
  NoteField,
  SelectField,
} from "@/components/ui/fields";
import { Figure, FormDialog } from "@/components/ui/form-dialog";
import type { Option } from "@/components/ui/option-select";
import { businessToday } from "@/lib/report-dates";
import {
  disposeAssetSchema,
  improveAssetSchema,
  recordDepreciationSchema,
  revalueAssetSchema,
  type DisposeAssetInput,
  type RevalueAssetInput,
} from "@/lib/validation/fixed-asset";
import {
  disposeAssetAction,
  improveAssetAction,
  recordDepreciationAction,
  revalueAssetAction,
} from "@/server/actions/fixed-assets.actions";

const TWO_COLUMNS = "grid gap-4 sm:grid-cols-2";

/** Books one month of depreciation. */
export function RecordDepreciationButton({
  entryId,
  month,
  date,
  amount,
}: {
  entryId: string;
  /** What it is for, such as "Des 2026". */
  month: string;
  date: Date;
  amount: number;
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  return (
    <FormDialog
      size="xs"
      variant="outline"
      button={t.recordDepreciation}
      title={`${t.recordDepreciationTitle}: ${month}`}
      description={t.depreciationHint}
      confirmLabel={t.confirmDepreciation}
      done={t.depreciationPosted}
      schema={recordDepreciationSchema}
      defaultValues={{ entryId, date }}
      action={recordDepreciationAction}
    >
      {({ control }) => (
        <>
          <Figure label={t.colAmount} amount={amount} />
          <DateField control={control} name="date" label={dict.common.date} />
        </>
      )}
    </FormDialog>
  );
}

/** What can happen to an asset besides its monthly depreciation. */
export function AssetActions({
  assetId,
  bookValue,
  cashBankAccounts,
  fundingAccounts,
}: {
  assetId: string;
  bookValue: number;
  cashBankAccounts: Option[];
  /** What more value can be paid with: cash, bank, or a debt. */
  fundingAccounts: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.assets;
  const date = businessToday();

  return (
    <>
      <FormDialog
        size="sm"
        variant="outline"
        button={t.addValue}
        description={t.addValueHint}
        done={t.improved}
        schema={improveAssetSchema}
        defaultValues={{ assetId, date, amount: 0, fundingAccountId: "", extraMonths: 0, note: "" }}
        action={improveAssetAction}
      >
        {({ control }) => (
          <>
            <div className={TWO_COLUMNS}>
              <MoneyField control={control} name="amount" label={dict.common.amount} />
              <DateField control={control} name="date" label={dict.common.date} />
            </div>
            <SelectField
              control={control}
              name="fundingAccountId"
              label={t.fundingAccount}
              options={fundingAccounts}
            />
            <CountField
              control={control}
              name="extraMonths"
              label={t.extraMonths}
              help={t.extraMonthsHint}
            />
            <NoteField control={control} name="note" label={t.notes} />
          </>
        )}
      </FormDialog>
      <FormDialog
        size="sm"
        variant="outline"
        button={t.revalue}
        description={t.revalueHint}
        done={t.revalued}
        schema={revalueAssetSchema}
        defaultValues={{ assetId, date, newBookValue: bookValue, extraMonths: 0, note: "" }}
        action={revalueAssetAction}
      >
        {({ control }) => (
          <>
            <Figure label={t.bookValue} amount={bookValue} />
            <div className={TWO_COLUMNS}>
              <MoneyField control={control} name="newBookValue" label={t.newBookValue} />
              <DateField control={control} name="date" label={dict.common.date} />
            </div>
            <ValueChange bookValue={bookValue} />
            <CountField
              control={control}
              name="extraMonths"
              label={t.extraMonths}
              help={t.extraMonthsHint}
            />
            <NoteField control={control} name="note" label={t.notes} />
          </>
        )}
      </FormDialog>
      <FormDialog
        size="sm"
        variant="outline"
        destructive
        button={t.dispose}
        description={t.disposeHint}
        confirmLabel={t.confirmDispose}
        done={t.disposed}
        schema={disposeAssetSchema}
        defaultValues={{
          assetId,
          date,
          proceeds: 0,
          cashAccountId: cashBankAccounts[0]?.id ?? "",
          note: "",
        }}
        action={disposeAssetAction}
      >
        {({ control }) => (
          <>
            <Figure label={t.bookValue} amount={bookValue} />
            <div className={TWO_COLUMNS}>
              <MoneyField control={control} name="proceeds" label={t.proceeds} />
              <DateField control={control} name="date" label={dict.common.date} />
            </div>
            <Proceeds bookValue={bookValue}>
              <SelectField
                control={control}
                name="cashAccountId"
                label={t.proceedsAccount}
                options={cashBankAccounts}
              />
            </Proceeds>
            <NoteField control={control} name="note" label={t.notes} />
          </>
        )}
      </FormDialog>
    </>
  );
}

function ValueChange({ bookValue }: { bookValue: number }) {
  const t = useI18n().dict.assets;
  const value = useWatch<RevalueAssetInput, "newBookValue">({ name: "newBookValue" });
  const change = value - bookValue;
  if (change === 0) return null;
  return change > 0 ? (
    <Figure label={t.revalueSurplus} amount={change} tone="good" />
  ) : (
    <Figure label={t.revalueImpairment} amount={-change} tone="bad" />
  );
}

/** The account the money came in on, once there is money, and the gain or loss. */
function Proceeds({ bookValue, children }: { bookValue: number; children: React.ReactNode }) {
  const t = useI18n().dict.assets;
  const proceeds = useWatch<DisposeAssetInput, "proceeds">({ name: "proceeds" });
  const gain = proceeds - bookValue;
  return (
    <>
      {proceeds > 0 && children}
      {gain > 0 && <Figure label={t.disposalGain} amount={gain} tone="good" />}
      {gain < 0 && <Figure label={t.disposalLoss} amount={-gain} tone="bad" />}
    </>
  );
}
