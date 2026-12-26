import { MyExpensesView } from "@/components/salesman/my-expenses-view";

export default async function WarehouseExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  return <MyExpensesView month={(await searchParams).month} category="OPERATIONAL" />;
}
