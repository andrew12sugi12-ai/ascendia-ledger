import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getCustomer } from "@/server/services/customers.service";
import { listActiveSalesmen } from "@/server/services/salesmen.service";
import { CustomerForm } from "@/components/customers/customer-form";

export default async function EditCustomerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const { id } = await params;
  const customer = await getCustomer(id);
  if (!customer) notFound();
  const salesmen = await listActiveSalesmen(customer.salesmanId);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.contacts.editCustomer}</h1>
      <CustomerForm
        customerId={customer.id}
        salesmen={salesmen.map((s) => ({ id: s.id, label: s.name }))}
        defaultValues={{
          name: customer.name,
          contactName: customer.contactName ?? "",
          phone: customer.phone ?? "",
          email: customer.email ?? "",
          address: customer.address ?? "",
          province: customer.province ?? "",
          city: customer.city ?? "",
          npwp: customer.npwp ?? "",
          isActive: customer.isActive,
          openingBalance: Number(customer.openingBalance),
          creditLimit: Number(customer.creditLimit),
          termDays: customer.termDays,
          cashOnly: customer.cashOnly,
          salesmanId: customer.salesmanId ?? "",
        }}
      />
    </div>
  );
}
