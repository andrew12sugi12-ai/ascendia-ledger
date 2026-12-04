import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listMyExpenseRequests } from "@/server/services/expense-requests.service";
import { ExpenseRequestForm } from "@/components/salesman/expense-request-form";
import { MyExpenseRequests } from "@/components/salesman/my-expense-requests";
import { MonthFilter } from "@/components/expenses/month-filter";

function currentMonthISO() {
  return new Date().toISOString().slice(0, 7);
}

export default async function WarehouseExpensesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const session = await auth();
  const user = session?.user;
  if (!user) redirect("/login");

  const dict = await getDict();
  const t = dict.expenseReq;

  const params = await searchParams;
  const month = params.month ?? currentMonthISO();
  const [year, monthNum] = month.split("-").map(Number);
  const start = new Date(year, monthNum - 1, 1);
  const end = new Date(year, monthNum, 0, 23, 59, 59);

  const requests = await listMyExpenseRequests(user.id, { start, end });
  const rows = requests.map((r) => ({
    id: r.id,
    date: new Date(r.date).toLocaleDateString("id-ID"),
    description: r.description,
    amount: r.amount,
    approvedAmount: r.approvedAmount,
    category: r.category,
    status: r.status,
    rejectReason: r.rejectReason,
    hasProof: r.hasProof,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <MonthFilter defaultValue={currentMonthISO()} />
      </div>

      <ExpenseRequestForm />

      <div className="space-y-3">
        <h2 className="text-lg font-semibold tracking-tight">{t.myTitle}</h2>
        <MyExpenseRequests rows={rows} />
      </div>
    </div>
  );
}
