import { PaymentForm } from "@/components/payments/payment-form";
import { findByName } from "@/lib/bank-match";
import { getDict } from "@/lib/i18n/server";
import { accountOption, listCashBankAccounts } from "@/server/services/accounts.service";
import { getBankPrefill } from "@/server/services/bank.service";
import {
  balanceOf,
  loadCustomerAccounts,
  loadSupplierAccounts,
} from "@/server/services/balances.service";
import { listActiveCustomers } from "@/server/services/customers.service";
import { listActiveSuppliers } from "@/server/services/suppliers.service";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; customerId?: string; supplierId?: string; bankLine?: string }>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const bankLine = await getBankPrefill(params.bankLine);
  // Someone no longer active may still have a bill to settle.
  const [customers, suppliers, accounts, customerAccounts, supplierAccounts] = await Promise.all([
    listActiveCustomers(params.customerId),
    listActiveSuppliers(params.supplierId),
    listCashBankAccounts(),
    loadCustomerAccounts(),
    loadSupplierAccounts(),
  ]);

  // The bank often writes down who sent the money.
  const named = (list: { id: string; name: string }[]) =>
    bankLine && findByName(list, bankLine.description);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.payments.newPayment}</h1>
      <PaymentForm
        customers={customers.map((c) => ({ id: c.id, label: c.name, hint: c.city ?? undefined }))}
        suppliers={suppliers.map((s) => ({ id: s.id, label: s.name }))}
        accounts={accounts.map(accountOption)}
        balances={Object.fromEntries(
          [...customerAccounts, ...supplierAccounts].map((a) => [a.id, balanceOf(a)])
        )}
        defaultType={
          params.type === "SUPPLIER_PAYMENT" || params.supplierId
            ? "SUPPLIER_PAYMENT"
            : "CUSTOMER_RECEIPT"
        }
        defaultCustomerId={params.customerId ?? named(customers)}
        defaultSupplierId={params.supplierId ?? named(suppliers)}
        bankLine={bankLine}
      />
    </div>
  );
}
