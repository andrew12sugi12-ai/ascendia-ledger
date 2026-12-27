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
import { listExpectedOrders } from "@/server/services/purchase-orders.service";
import { listActiveSuppliers } from "@/server/services/suppliers.service";

export default async function NewPaymentPage({
  searchParams,
}: {
  searchParams: Promise<{
    type?: string;
    customerId?: string;
    supplierId?: string;
    po?: string;
    bankLine?: string;
  }>;
}) {
  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const [bankLine, orders] = await Promise.all([
    getBankPrefill(params.bankLine),
    listExpectedOrders(),
  ]);
  // Opened from an order, to pay a deposit for it.
  const order = orders.find((o) => o.id === params.po);
  const supplierId = order?.supplierId ?? params.supplierId;
  // Someone no longer active may still have a bill to settle.
  const [customers, suppliers, accounts, customerAccounts, supplierAccounts] = await Promise.all([
    listActiveCustomers(params.customerId),
    listActiveSuppliers(supplierId),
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
          params.type === "SUPPLIER_PAYMENT" || supplierId
            ? "SUPPLIER_PAYMENT"
            : "CUSTOMER_RECEIPT"
        }
        defaultCustomerId={params.customerId ?? named(customers)}
        defaultSupplierId={supplierId ?? named(suppliers)}
        orders={orders.map(({ id, number, supplierId }) => ({ id, number, supplierId }))}
        defaultOrderId={order?.id}
        bankLine={bankLine}
      />
    </div>
  );
}
