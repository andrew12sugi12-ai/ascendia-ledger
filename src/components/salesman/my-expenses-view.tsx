import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { MonthFilter } from "@/components/expenses/month-filter";
import { ExpenseRequestForm } from "@/components/salesman/expense-request-form";
import { MyExpenseRequests } from "@/components/salesman/my-expense-requests";
import { getDict } from "@/lib/i18n/server";
import { monthRange } from "@/lib/report-dates";
import type { EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import { listMyExpenseRequests } from "@/server/services/expense-requests.service";

/** The expense claims of whoever is signed in: the same page for sales and warehouse. */
export async function MyExpensesView({
  month,
  category,
}: {
  month?: string;
  /** What this person's costs usually are. */
  category: (typeof EXPENSE_CATEGORIES)[number];
}) {
  const [dict, session] = await Promise.all([getDict(), auth()]);
  if (!session?.user) redirect("/login");
  const t = dict.expenseReq;
  const rows = await listMyExpenseRequests(session.user.id, monthRange(month));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <ExpenseRequestForm category={category} />

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold tracking-tight">{t.myTitle}</h2>
          <MonthFilter defaultValue={monthRange().month} />
        </div>
        <MyExpenseRequests rows={rows} />
      </div>
    </div>
  );
}
