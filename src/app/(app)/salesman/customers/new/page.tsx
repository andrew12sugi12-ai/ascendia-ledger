import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { MyCustomerForm } from "@/components/salesman/my-customer-form";

export default async function NewSalesmanCustomerPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const dict = await getDict();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">{dict.myToko.add}</h1>
      <MyCustomerForm />
    </div>
  );
}
