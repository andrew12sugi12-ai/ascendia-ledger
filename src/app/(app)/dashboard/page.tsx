import { auth } from "@/auth";
import { getDict, getLocale } from "@/lib/i18n/server";
import { OwnerDashboard } from "@/components/dashboard/owner-dashboard";
import { BookkeeperDashboard } from "@/components/dashboard/bookkeeper-dashboard";

export default async function DashboardPage() {
  const [dict, locale, session] = await Promise.all([getDict(), getLocale(), auth()]);

  // Admins (owner / director) get the state of the business; bookkeepers get the
  // accounting work queue. Warehouse and sales have their own home pages and
  // never reach here (walled off in middleware).
  if (session?.user?.role === "ADMIN") {
    return <OwnerDashboard dict={dict} locale={locale} />;
  }
  return <BookkeeperDashboard dict={dict} locale={locale} />;
}
