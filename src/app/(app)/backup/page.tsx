import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { auth } from "@/auth";
import { buttonVariants } from "@/components/ui/button";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { lastBackup } from "@/server/services/backup.service";

export default async function BackupPage() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");
  const [dict, last] = await Promise.all([getDict(), lastBackup()]);
  const t = dict.backup;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <section className="space-y-3 rounded-lg border p-5">
        <h2 className="text-lg font-medium">{t.downloadTitle}</h2>
        <p className="text-sm">{t.downloadBody}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {/* A plain link: the browser saves the file and stays on this page. */}
          <a href="/api/backup" download className={buttonVariants()}>
            <Download />
            {t.download}
          </a>
          <p className="text-sm text-muted-foreground">
            {last
              ? fill(t.lastTime, {
                  date: last.at.toLocaleString("id-ID", {
                    dateStyle: "long",
                    timeStyle: "short",
                    timeZone: "Asia/Jakarta",
                  }),
                  name: last.by,
                })
              : t.never}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">{t.keepSafe}</p>
      </section>

      <section className="space-y-3 rounded-lg border p-5">
        <h2 className="text-lg font-medium">{t.autoTitle}</h2>
        <p className="text-sm">{t.autoBody}</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>{t.auto1}</li>
          <li>{t.auto2}</li>
          <li>{t.auto3}</li>
          <li>{t.auto4}</li>
        </ol>
      </section>
    </div>
  );
}
