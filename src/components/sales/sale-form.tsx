"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { ProductLines, type ProductOption } from "@/components/products/product-lines";
import { CreditCheck } from "@/components/sales/credit-check";
import { DiscountFields, SaleTotals, useSaleTotals } from "@/components/sales/discount-fields";
import { SaleHelp } from "@/components/sales/sale-help";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchSelect } from "@/components/ui/search-select";
import { useAction } from "@/components/use-action";
import { creditProblems, type CreditReason, type CreditSnapshot } from "@/lib/credit";
import { dueDateFromTerms } from "@/lib/due";
import { businessToday } from "@/lib/report-dates";
import { saleSchema, type SaleInput } from "@/lib/validation/sale";
import { recordSaleAction, updateSaleAction } from "@/server/actions/sales.actions";

const NOBODY = "none";

type Props = {
  customers: Option[];
  accounts: Option[];
  products: ProductOption[];
  salesmen: Option[];
  /** Customer id → the salesman who looks after that toko. */
  customerSalesman: Record<string, string>;
  /** Customer id → where the toko stands with its credit. */
  creditMap: Record<string, CreditSnapshot>;
  /** Choosing this account means the sale is on credit. */
  arAccountId?: string;
  /** The sale being edited, and what it already adds to its customer's debt. */
  sale?: { id: string; values: SaleInput; owed: number };
};

export function SaleForm(props: Props) {
  const form = useForm<SaleInput>({
    resolver: zodResolver(saleSchema),
    defaultValues: props.sale?.values ?? {
      date: businessToday(),
      customerId: "",
      salesmanId: "",
      paymentAccountId: "",
      reference: "",
      customerPo: "",
      isPpn: false,
      fakturNumber: "",
      lines: [{ productId: "", quantity: 1, unitPrice: 0 }],
    },
  });
  return (
    <Form {...form}>
      <SaleHelp saleId={props.sale?.id}>
        <SaleFields form={form} {...props} />
      </SaleHelp>
    </Form>
  );
}

function SaleFields({
  form,
  customers,
  accounts,
  products,
  salesmen,
  customerSalesman,
  creditMap,
  arAccountId,
  sale,
}: Props & { form: ReturnType<typeof useForm<SaleInput>> }) {
  const { dict } = useI18n();
  const { run, go, busy } = useAction();
  const { control } = form;
  const { total, isPpn } = useSaleTotals();

  // The due date and the salesman follow the customer, until someone fills them in.
  const [ownDueDate, setOwnDueDate] = useState(!!sale);
  const [ownSalesman, setOwnSalesman] = useState(!!sale);
  function followCustomer() {
    const { customerId, paymentAccountId, date } = form.getValues();
    if (!ownDueDate) {
      const terms = paymentAccountId === arAccountId ? (creditMap[customerId]?.termDays ?? 0) : 0;
      form.setValue("dueDate", (date && dueDateFromTerms(date, terms)) || undefined);
    }
    if (!ownSalesman) form.setValue("salesmanId", customerSalesman[customerId] ?? "");
  }

  const [customerId, accountId] = form.watch(["customerId", "paymentAccountId"]);
  const credit = accountId && accountId === arAccountId ? creditMap[customerId] : undefined;
  const sameDebtor =
    sale?.values.customerId === customerId && sale.values.paymentAccountId === accountId;
  const charge = total - (sameDebtor ? sale.owed : 0);
  // The server checks again. If it knows more than this page does, add its reasons.
  const [refused, setRefused] = useState<CreditReason[]>([]);
  const [accepted, setAccepted] = useState(false);
  const found = credit && charge > 0 ? creditProblems(credit, charge) : [];
  const problems = credit ? [...new Set([...found, ...refused])] : [];
  function newDebtor() {
    setRefused([]);
    setAccepted(false);
    followCustomer();
  }

  async function onSubmit(values: SaleInput) {
    if (problems.length > 0 && !accepted) {
      toast.error(dict.credit.tickToContinue);
      return;
    }
    const options = { override: accepted };
    await run(
      () =>
        sale ? updateSaleAction(sale.id, values, options) : recordSaleAction(values, options),
      ({ id }) => {
        toast.success(sale ? dict.common.saved : dict.sales.saleRecorded);
        go(`/sales/${id}`);
      },
      (reason) => reason.code === "CREDIT" && setRefused(reason.reasons as CreditReason[])
    );
  }

  return (
    <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field control={control} name="customerId" label={dict.sales.customer}>
          {(field) => (
            <SearchSelect
              ref={field.ref}
              options={customers}
              placeholder={dict.sales.selectCustomer}
              value={field.value}
              onValueChange={(id) => {
                field.onChange(id);
                newDebtor();
              }}
            />
          )}
        </Field>
        <Field control={control} name="paymentAccountId" label={dict.purchases.paymentAccount}>
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={accounts}
              placeholder={dict.journal.selectAccount}
              value={field.value}
              onValueChange={(id) => {
                field.onChange(id);
                newDebtor();
              }}
            />
          )}
        </Field>
        <Field control={control} name="salesmanId" label={dict.contacts.salesman}>
          {(field) => (
            <OptionSelect
              ref={field.ref}
              options={[{ id: NOBODY, label: dict.contacts.noSalesman }, ...salesmen]}
              value={field.value || NOBODY}
              onValueChange={(id) => {
                setOwnSalesman(true);
                field.onChange(id === NOBODY ? "" : id);
              }}
            />
          )}
        </Field>
        <Field control={control} name="date" label={dict.common.date}>
          {(field) => (
            <DateInput
              ref={field.ref}
              value={field.value}
              onValueChange={(date) => {
                field.onChange(date);
                followCustomer();
              }}
            />
          )}
        </Field>
        <Field control={control} name="dueDate" label={dict.contacts.dueDate}>
          {(field) => (
            <DateInput
              ref={field.ref}
              value={field.value}
              onValueChange={(date) => {
                setOwnDueDate(true);
                field.onChange(date);
              }}
            />
          )}
        </Field>
        <Field control={control} name="reference" label={dict.sales.invoiceNo}>
          {(field) => <Input placeholder={dict.sales.automatic} {...field} />}
        </Field>
        <Field control={control} name="customerPo" label={dict.sales.customerPo}>
          {(field) => <Input placeholder={dict.common.optional} {...field} />}
        </Field>
      </div>

      {credit && (
        <CreditCheck
          credit={credit}
          charge={charge}
          problems={problems}
          accepted={accepted}
          onAccept={setAccepted}
        />
      )}

      <ProductLines
        products={products}
        priceField="unitPrice"
        priceLabel={dict.sales.unitPrice}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Field
            control={control}
            name="isPpn"
            label={dict.sales.ppnLabel}
            help={dict.sales.ppnHelp}
          >
            {(field) => (
              <OptionSelect
                ref={field.ref}
                options={[
                  { id: "no", label: dict.sales.ppnOff },
                  { id: "yes", label: dict.sales.ppnOn },
                ]}
                value={field.value ? "yes" : "no"}
                onValueChange={(id) => field.onChange(id === "yes")}
              />
            )}
          </Field>
          {isPpn ? (
            <Field
              control={control}
              name="fakturNumber"
              label={dict.sales.fakturNumber}
              help={dict.sales.fakturHelp}
            >
              {(field) => <Input placeholder={dict.common.optional} {...field} />}
            </Field>
          ) : (
            <div className="hidden sm:block" />
          )}
          <DiscountFields />
        </div>
        <SaleTotals />
      </div>

      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy
            ? dict.common.saving
            : sale
              ? dict.common.saveChanges
              : dict.sales.recordSale}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => go(sale ? `/sales/${sale.id}` : "/sales")}
        >
          {dict.common.cancel}
        </Button>
      </div>
    </form>
  );
}
