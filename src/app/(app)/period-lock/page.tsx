import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { PeriodLockForm } from "@/components/admin/period-lock-form";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { getLockedDay } from "@/server/services/period.service";

export default async function PeriodLockPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");
  const [dict, lockedDay] = await Promise.all([getDict(), getLockedDay()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{dict.admin.periodLock}</h1>
        <p className="text-sm text-muted-foreground">
          {lockedDay
            ? fill(dict.admin.lockedUntil, {
                date: new Date(lockedDay).toLocaleDateString("id-ID"),
              })
            : dict.admin.notLocked}
        </p>
      </div>
      <PeriodLockForm lockedDay={lockedDay} />
    </div>
  );
}
