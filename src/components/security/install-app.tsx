import { Smartphone } from "lucide-react";
import type { Dict } from "@/lib/i18n/dictionaries";

/** How to put the ERP on the home screen of a phone. */
export function InstallApp({ dict }: { dict: Dict }) {
  const t = dict.install;
  return (
    <section className="space-y-3 rounded-lg border p-5">
      <h2 className="flex items-center gap-2 font-medium">
        <Smartphone className="size-4 text-muted-foreground" />
        {t.title}
      </h2>
      <p className="text-sm text-muted-foreground">{t.help}</p>
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {(["iphone", "android"] as const).map((phone) => (
          <div key={phone}>
            <dt className="font-medium">{t[phone].name}</dt>
            <dd>
              <ol className="mt-1 list-decimal space-y-1 pl-4 text-muted-foreground">
                {t[phone].steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
