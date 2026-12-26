import { LinkButton } from "@/components/ui/link-button";
import { getDict } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = (await getDict()).errorPage;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">{t.notFoundTitle}</h1>
      <p className="text-muted-foreground">{t.notFoundBody}</p>
      <LinkButton href="/dashboard">{t.home}</LinkButton>
    </div>
  );
}
