import { LinkButton } from "@/components/ui/link-button";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { PAGE_SIZE, type SearchParams } from "@/lib/list-params";

/** Which part of a long list this is, and the way to the rest of it. */
export async function Pager({
  page,
  total,
  params,
}: {
  page: number;
  total: number;
  params: SearchParams;
}) {
  const t = (await getDict()).list;
  if (total === 0) return null;
  const pages = Math.ceil(total / PAGE_SIZE);
  const link = (to: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && value) next.set(key, value);
    }
    next.set("page", String(to));
    return `?${next}`;
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <p>
        {fill(t.showing, {
          from: Math.min(total, (page - 1) * PAGE_SIZE + 1),
          to: Math.min(total, page * PAGE_SIZE),
          total,
        })}
      </p>
      {pages > 1 && (
        <div className="flex gap-2">
          {page > 1 && (
            <LinkButton href={link(Math.min(page - 1, pages))} variant="outline" size="sm">
              {t.previous}
            </LinkButton>
          )}
          {page < pages && (
            <LinkButton href={link(page + 1)} variant="outline" size="sm">
              {t.next}
            </LinkButton>
          )}
        </div>
      )}
    </div>
  );
}
