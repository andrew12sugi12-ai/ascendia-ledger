import { getDict } from "@/lib/i18n/server";
import { SalesmanForm } from "@/components/salesmen/salesman-form";
import { listSalesmanLoginUsers } from "@/server/services/salesmen.service";

export default async function NewSalesmanPage() {
  const dict = await getDict();
  const users = await listSalesmanLoginUsers();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.salesmen.newSalesman}</h1>
      <SalesmanForm users={users.map((u) => ({ id: u.id, label: `${u.name} (${u.email})` }))} />
    </div>
  );
}
