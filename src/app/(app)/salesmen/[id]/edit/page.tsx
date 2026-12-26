import { notFound } from "next/navigation";
import { getDict } from "@/lib/i18n/server";
import { getSalesman, listSalesmanLoginUsers } from "@/server/services/salesmen.service";
import { SalesmanForm } from "@/components/salesmen/salesman-form";

export default async function EditSalesmanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const dict = await getDict();
  const { id } = await params;
  const salesman = await getSalesman(id);
  if (!salesman) notFound();
  const users = await listSalesmanLoginUsers(salesman.userId);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.salesmen.editSalesman}</h1>
      <SalesmanForm
        salesmanId={salesman.id}
        users={users.map((u) => ({ id: u.id, label: `${u.name} (${u.email})` }))}
        defaultValues={{
          name: salesman.name,
          phone: salesman.phone ?? "",
          monthlyTarget: Number(salesman.monthlyTarget),
          isActive: salesman.isActive,
          userId: salesman.userId ?? "",
        }}
      />
    </div>
  );
}
