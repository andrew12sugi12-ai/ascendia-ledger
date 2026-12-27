"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { BankNote } from "@/components/bank/bank-note";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { businessToday } from "@/lib/report-dates";
import { PAYMENT_METHODS, paymentSchema, type PaymentInput } from "@/lib/validation/payment";
import { recordPaymentAction } from "@/server/actions/payments.actions";
import type { BankPrefill } from "@/server/services/bank.service";

/** Not for an order: the choice an empty value can't stand for. */
const BILLS = "bills";

export function PaymentForm({
  customers,
  suppliers,
  accounts,
  balances,
  defaultType,
  defaultCustomerId = "",
  defaultSupplierId = "",
  orders,
  defaultOrderId,
  bankLine,
}: {
  customers: Option[];
  suppliers: Option[];
  accounts: Option[];
  /** Customer or supplier id → what is still open. */
  balances: Record<string, number>;
  defaultType: PaymentInput["type"];
  defaultCustomerId?: string;
  defaultSupplierId?: string;
  /** Orders to suppliers that wait for goods: a deposit can be paid for these. */
  orders: { id: string; number: string; supplierId: string }[];
  defaultOrderId?: string;
  /** The line of the bank statement this payment is recorded from. */
  bankLine?: BankPrefill;
}) {
  const { dict } = useI18n();
  const t = dict.payments;
  const { run, go, busy } = useAction();

  const form = useForm<PaymentInput>({
    resolver: zodResolver(paymentSchema),
    defaultValues: {
      date: bankLine?.date ?? businessToday(),
      type: defaultType,
      method: "TRANSFER",
      customerId: defaultCustomerId,
      supplierId: defaultSupplierId,
      purchaseOrderId: defaultOrderId,
      accountId: bankLine?.accountId ?? "",
      amount: bankLine?.amount ?? 0,
      reference: "",
      memo: "",
    },
  });
  const { control } = form;
  const values = form.watch();
  const amount = values.amount || 0;

  const isReceipt = values.type === "CUSTOMER_RECEIPT";
  const isGiro = values.method === "GIRO" || values.method === "CEK";
  const canDiscount = isReceipt && !isGiro;
  const canExchange = !isReceipt && !isGiro;

  const partyId = isReceipt ? values.customerId : values.supplierId;
  const ordersHere = isReceipt ? [] : orders.filter((o) => o.supplierId === values.supplierId);
  const order = ordersHere.find((o) => o.id === values.purchaseOrderId);
  const open = partyId ? Math.max(0, balances[partyId] ?? 0) : undefined;
  const extra = open === undefined || order ? 0 : amount - open;
  const exchange = canExchange && values.cashAmount && amount ? amount - values.cashAmount : 0;

  // Only what is on the screen counts: a discount typed before switching to a giro
  // must not be saved.
  const onSubmit = (v: PaymentInput) =>
    run(
      () =>
        recordPaymentAction({
          ...v,
          customerId: isReceipt ? v.customerId : undefined,
          supplierId: isReceipt ? undefined : v.supplierId,
          purchaseOrderId: order?.id,
          discount: canDiscount ? v.discount : undefined,
          cashAmount: canExchange ? v.cashAmount : undefined,
          instrumentNumber: isGiro ? v.instrumentNumber : undefined,
          instrumentBank: isGiro ? v.instrumentBank : undefined,
          dueDate: isGiro ? v.dueDate : undefined,
        }),
      () => {
        toast.success(t.paymentRecorded);
        go(bankLine?.back ?? (order ? `/purchases/orders/${order.id}` : "/payments"));
      }
    );

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-xl space-y-4">
        {bankLine && <BankNote line={bankLine} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="type" label={t.paymentType}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[
                  { id: "CUSTOMER_RECEIPT", label: t.receiveFromCustomer },
                  { id: "SUPPLIER_PAYMENT", label: t.paySupplier },
                ]}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
          <Field control={control} name="method" label={t.method}>
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={PAYMENT_METHODS.map((id) => ({ id, label: t.methodLabels[id] }))}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        </div>

        {isGiro && (
          <div className="grid gap-4 rounded-md border border-dashed p-4 sm:grid-cols-3">
            <Field control={control} name="instrumentNumber" label={t.instrumentNumber}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </Field>
            <Field control={control} name="instrumentBank" label={t.instrumentBank}>
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </Field>
            <Field control={control} name="dueDate" label={t.giroDueDate}>
              {(field) => (
                <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
              )}
            </Field>
          </div>
        )}

        {isReceipt ? (
          <Field key="customer" control={control} name="customerId" label={dict.sales.customer}>
            {(field) => (
              <SearchSelect
                ref={field.ref}
                options={customers}
                placeholder={dict.sales.selectCustomer}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        ) : (
          <Field
            key="supplier"
            control={control}
            name="supplierId"
            label={dict.purchases.supplier}
          >
            {(field) => (
              <SearchSelect
                ref={field.ref}
                options={suppliers}
                placeholder={dict.purchases.selectSupplier}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        )}
        {ordersHere.length > 0 && (
          <Field
            control={control}
            name="purchaseOrderId"
            label={dict.po.payFor}
            help={order ? dict.po.depositHelp : undefined}
          >
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[
                  { id: BILLS, label: dict.po.payBills },
                  ...ordersHere.map((o) => ({
                    id: o.id,
                    label: fill(dict.po.payDeposit, { number: o.number }),
                  })),
                ]}
                value={order ? order.id : BILLS}
                onValueChange={(id) => field.onChange(id === BILLS ? undefined : id)}
              />
            )}
          </Field>
        )}
        {open !== undefined && !order && (
          <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
            {fill(isReceipt ? t.owedNow : t.oweNow, { amount: formatIDR(open) })}
            {open > 0 && open !== amount && (
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => form.setValue("amount", open, { shouldValidate: true })}
              >
                {t.payAll}
              </button>
            )}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="date" label={dict.common.date}>
            {(field) => (
              <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
            )}
          </Field>
          <Field control={control} name="amount" label={dict.common.amount}>
            {(field) => (
              <CurrencyInput
                ref={field.ref}
                value={field.value}
                onValueChange={(v) => field.onChange(v ?? 0)}
              />
            )}
          </Field>
        </div>

        {extra > 0.005 && (
          <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
            <p className="font-medium">{t.overpaidTitle}</p>
            <p className="text-muted-foreground">
              {fill(isReceipt ? t.overpaidCustomer : t.overpaidSupplier, {
                amount: formatIDR(extra),
              })}
            </p>
          </div>
        )}

        {canDiscount && (
          <Field control={control} name="discount" label={t.discount} help={t.discountHint}>
            {(field) => (
              <CurrencyInput
                ref={field.ref}
                className="max-w-xs"
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        )}
        {canDiscount && !!values.discount && (
          <p className="text-sm font-medium">
            {t.netReceived}: {formatIDR(Math.max(0, amount - values.discount))}
          </p>
        )}

        <Field
          control={control}
          name="accountId"
          label={isReceipt ? t.depositInto : t.payFrom}
          help={isGiro && isReceipt ? t.depositBankHint : undefined}
        >
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={accounts}
              placeholder={t.selectAccount}
              value={field.value}
              onValueChange={field.onChange}
            />
          )}
        </Field>

        {canExchange && (
          <Field control={control} name="cashAmount" label={t.cashAmount} help={t.cashAmountHelp}>
            {(field) => (
              <CurrencyInput
                ref={field.ref}
                className="max-w-xs"
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
        )}
        {exchange !== 0 && (
          <p className={`text-sm font-medium ${exchange > 0 ? "text-success" : "text-destructive"}`}>
            {exchange > 0 ? t.fxGain : t.fxLoss}: {formatIDR(Math.abs(exchange))}
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field control={control} name="reference" label={dict.common.reference}>
            {(field) => <Input placeholder={t.referencePlaceholder} {...field} />}
          </Field>
          <Field control={control} name="memo" label={dict.common.memo}>
            {(field) => <Input placeholder={dict.common.optional} {...field} />}
          </Field>
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.recordPayment}
          </Button>
          <Button type="button" variant="outline" onClick={() => go("/payments")}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
