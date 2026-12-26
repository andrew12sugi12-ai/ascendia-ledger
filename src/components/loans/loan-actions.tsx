"use client";

import { useWatch } from "react-hook-form";
import { useI18n } from "@/components/i18n-provider";
import {
  DateField,
  MoneyField,
  NoteField,
  PercentField,
  SelectField,
} from "@/components/ui/fields";
import { Figure, FormDialog } from "@/components/ui/form-dialog";
import type { Option } from "@/components/ui/option-select";
import { businessToday } from "@/lib/report-dates";
import {
  loanPaymentSchema,
  loanPayoffSchema,
  loanPrepaymentSchema,
  loanRateChangeSchema,
  loanWriteOffSchema,
  type LoanPayoffInput,
} from "@/lib/validation/loan";
import {
  recordLoanPaymentAction,
  recordLoanPayoffAction,
  recordLoanPrepaymentAction,
  recordLoanRateChangeAction,
  recordLoanWriteOffAction,
} from "@/server/actions/loans.actions";

const TWO_COLUMNS = "grid gap-4 sm:grid-cols-2";

export function RecordPaymentButton({
  installmentId,
  sequence,
  totalDue,
  accounts,
}: {
  installmentId: string;
  sequence: number;
  totalDue: number;
  /** Cash and bank. */
  accounts: Option[];
}) {
  const t = useI18n().dict.loans;
  return (
    <FormDialog
      size="xs"
      variant="outline"
      button={t.recordPayment}
      title={`${t.recordPayment} #${sequence}`}
      description={t.paymentHint}
      confirmLabel={t.confirmPayment}
      done={t.paymentPosted}
      schema={loanPaymentSchema}
      defaultValues={{
        installmentId,
        date: businessToday(),
        paymentAccountId: accounts[0]?.id ?? "",
      }}
      action={recordLoanPaymentAction}
    >
      {({ control }) => (
        <>
          <Figure label={t.colTotalDue} amount={totalDue} />
          <DateField control={control} name="date" label={t.paymentDate} />
          <SelectField
            control={control}
            name="paymentAccountId"
            label={t.paymentAccount}
            options={accounts}
          />
        </>
      )}
    </FormDialog>
  );
}

/** What can happen to a running loan besides its installments. */
export function LoanActions({
  loanId,
  outstanding,
  annualRate,
  isBullet,
  accounts,
  writeOffAccounts,
}: {
  loanId: string;
  /** The principal that is left. */
  outstanding: number;
  annualRate: number;
  isBullet: boolean;
  accounts: Option[];
  writeOffAccounts: Option[];
}) {
  const t = useI18n().dict.loans;
  const date = businessToday();
  const paymentAccountId = accounts[0]?.id ?? "";

  return (
    <>
      {!isBullet && (
        <>
          <FormDialog
            size="sm"
            variant="outline"
            button={t.prepay}
            description={t.prepayHint}
            done={t.prepaid}
            schema={loanPrepaymentSchema}
            defaultValues={{ loanId, date, amount: 0, paymentAccountId }}
            action={recordLoanPrepaymentAction}
          >
            {({ control }) => (
              <>
                <Figure label={t.outstanding} amount={outstanding} />
                <div className={TWO_COLUMNS}>
                  <MoneyField control={control} name="amount" label={t.prepayAmount} />
                  <DateField control={control} name="date" label={t.paymentDate} />
                </div>
                <SelectField
                  control={control}
                  name="paymentAccountId"
                  label={t.paymentAccount}
                  options={accounts}
                />
              </>
            )}
          </FormDialog>
          <FormDialog
            size="sm"
            variant="outline"
            button={t.changeRate}
            description={t.changeRateHint}
            done={t.rateChanged}
            schema={loanRateChangeSchema}
            defaultValues={{ loanId, date, newAnnualRate: annualRate }}
            action={recordLoanRateChangeAction}
          >
            {({ control }) => (
              <div className={TWO_COLUMNS}>
                <PercentField control={control} name="newAnnualRate" label={t.newRate} />
                <DateField control={control} name="date" label={t.effectiveDate} />
              </div>
            )}
          </FormDialog>
        </>
      )}
      <FormDialog
        size="sm"
        variant="outline"
        button={t.payoff}
        description={t.payoffHint}
        confirmLabel={t.confirmPayoff}
        done={t.paidOff}
        schema={loanPayoffSchema}
        defaultValues={{ loanId, date, paymentAccountId, settlementAmount: outstanding }}
        action={recordLoanPayoffAction}
      >
        {({ control }) => (
          <>
            <Figure label={t.outstanding} amount={outstanding} />
            <div className={TWO_COLUMNS}>
              <MoneyField
                control={control}
                name="settlementAmount"
                label={t.settlementAmount}
                help={t.settlementHelp}
              />
              <DateField control={control} name="date" label={t.paymentDate} />
            </div>
            <ExtraInterest outstanding={outstanding} />
            <SelectField
              control={control}
              name="paymentAccountId"
              label={t.paymentAccount}
              options={accounts}
            />
          </>
        )}
      </FormDialog>
      <FormDialog
        size="sm"
        variant="outline"
        destructive
        button={t.writeOff}
        description={t.writeOffHint}
        confirmLabel={t.confirmWriteOff}
        done={t.writtenOff}
        schema={loanWriteOffSchema}
        defaultValues={{ loanId, date, creditAccountId: writeOffAccounts[0]?.id ?? "", note: "" }}
        action={recordLoanWriteOffAction}
      >
        {({ control }) => (
          <>
            <Figure label={t.outstanding} amount={outstanding} />
            <DateField control={control} name="date" label={t.effectiveDate} />
            <SelectField
              control={control}
              name="creditAccountId"
              label={t.writeOffAccount}
              help={t.writeOffNote}
              options={writeOffAccounts}
            />
            <NoteField control={control} name="note" label={t.notes} />
          </>
        )}
      </FormDialog>
    </>
  );
}

function ExtraInterest({ outstanding }: { outstanding: number }) {
  const t = useI18n().dict.loans;
  const settlement = useWatch<LoanPayoffInput, "settlementAmount">({ name: "settlementAmount" });
  const extra = (settlement ?? 0) - outstanding;
  return extra > 0 && <Figure label={t.payoffInterest} amount={extra} />;
}
