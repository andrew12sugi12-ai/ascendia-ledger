"use client";

import { useI18n } from "@/components/i18n-provider";
import { DateField, TextField } from "@/components/ui/fields";
import { Figure, FormDialog } from "@/components/ui/form-dialog";
import { businessToday } from "@/lib/report-dates";
import { giroBounceSchema, giroClearSchema } from "@/lib/validation/payment";
import { bounceGiroPaymentAction, clearGiroPaymentAction } from "@/server/actions/payments.actions";

/** What the bank did with a giro/cek. The day matters: it is when the money is in the bank. */
export function GiroPaymentActions({
  paymentId,
  about,
  amount,
}: {
  paymentId: string;
  /** Whose giro it is and its number. */
  about: string;
  amount: number;
}) {
  const { dict } = useI18n();
  const t = dict.payments;
  const date = businessToday();
  return (
    <>
      <FormDialog
        button={t.clear}
        description={about}
        done={t.giroCleared}
        variant="outline"
        size="xs"
        schema={giroClearSchema}
        defaultValues={{ date }}
        action={(values) => clearGiroPaymentAction(paymentId, values)}
      >
        {({ control }) => (
          <>
            <Figure label={dict.common.amount} amount={amount} />
            <DateField control={control} name="date" label={t.clearedOn} />
          </>
        )}
      </FormDialog>
      <FormDialog
        button={t.bounce}
        description={about}
        done={t.giroBounced}
        variant="outline"
        size="xs"
        destructive
        schema={giroBounceSchema}
        defaultValues={{ date, reason: "" }}
        action={(values) => bounceGiroPaymentAction(paymentId, values)}
      >
        {({ control }) => (
          <>
            <Figure label={dict.common.amount} amount={amount} />
            <DateField control={control} name="date" label={t.bouncedOn} />
            <TextField control={control} name="reason" label={t.bounceReason} />
          </>
        )}
      </FormDialog>
    </>
  );
}
