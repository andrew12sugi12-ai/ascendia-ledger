"use client";

import { useI18n } from "@/components/i18n-provider";
import { DateField } from "@/components/ui/fields";
import { FormDialog } from "@/components/ui/form-dialog";
import { businessToday } from "@/lib/report-dates";
import { portArrivalSchema } from "@/lib/validation/purchase-order";
import { arriveAtPortAction } from "@/server/actions/purchase-orders.actions";

/** The goods are in the port. The warehouse sees it, and when to expect them. */
export function PortButton({
  orderId,
  name,
  expectedDate,
}: {
  orderId: string;
  name: string;
  expectedDate: Date | null;
}) {
  const { dict } = useI18n();
  const t = dict.po;
  return (
    <FormDialog
      button={t.toPort}
      description={name}
      size="sm"
      confirmLabel={dict.common.saveChanges}
      schema={portArrivalSchema}
      defaultValues={{ portDate: businessToday(), expectedDate: expectedDate ?? undefined }}
      action={(values) => arriveAtPortAction(orderId, values)}
      done={t.toPortDone}
    >
      {({ control }) => (
        <>
          <DateField control={control} name="portDate" label={t.portDate} />
          <DateField
            control={control}
            name="expectedDate"
            label={t.expected}
            help={t.expectedAfterPort}
          />
        </>
      )}
    </FormDialog>
  );
}
