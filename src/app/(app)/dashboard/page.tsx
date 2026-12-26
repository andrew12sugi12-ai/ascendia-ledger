import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { OwnerDashboard } from "@/components/dashboard/owner-dashboard";
import { BookkeeperDashboard } from "@/components/dashboard/bookkeeper-dashboard";

export default async function DashboardPage() {
  const dict = await getDict();
  const session = await auth();
  const role = session?.user?.role;

  // Admins (owner / director) get the strategic overview; bookkeepers get the
  // accounting work queue. Warehouse and sales have their own home pages and
  // never reach here (walled off in middleware).
  if (role === "ADMIN") {
    return <OwnerDashboard dict={dict} />;
  }
  return <BookkeeperDashboard dict={dict} />;
}
