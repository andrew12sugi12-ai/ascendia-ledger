import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ListFilters } from "@/components/ui/list-filters";
import { Pager } from "@/components/ui/pager";
import { auditSummary } from "@/lib/audit-detail";
import { getDict } from "@/lib/i18n/server";
import { readListFilter, type SearchParams } from "@/lib/list-params";
import { listAuditLogs } from "@/server/services/audit.service";

export default async function AuditLogPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await auth();
  if (session?.user.role !== "ADMIN") redirect("/dashboard");

  const [dict, params] = await Promise.all([getDict(), searchParams]);
  const filter = readListFilter(params);
  const { rows, total } = await listAuditLogs(filter);
  const t = dict.admin;
  const actions: Record<string, string> = dict.auditActions;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.auditLog}</h1>
        <p className="text-sm text-muted-foreground">{t.auditHelp}</p>
      </div>
      <ListFilters
        placeholder={t.auditSearch}
        statuses={Object.entries(actions).map(([id, label]) => ({ id, label }))}
      />

      <ul className="divide-y rounded-xl border bg-card">
        {rows.map((log) => (
          <li key={log.id}>
            <details className="px-4 py-3">
              <summary className="cursor-pointer text-sm">
                <span className="font-medium">{actions[log.action] ?? log.action}</span>
                <span className="text-muted-foreground">
                  {" · "}
                  {log.user.name}
                  {" · "}
                  {log.createdAt.toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short" })}
                </span>
                <span className="block text-xs text-muted-foreground wrap-anywhere">
                  {auditSummary(log.detail)}
                </span>
              </summary>
              <pre className="mt-2 rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap wrap-anywhere">
                {pretty(log.detail)}
              </pre>
            </details>
          </li>
        ))}
        {rows.length === 0 && (
          <li className="py-8 text-center text-sm text-muted-foreground">
            {total === 0 && !filter.q && !filter.status && !filter.from && !filter.to
              ? t.noAuditLogs
              : dict.list.nothing}
          </li>
        )}
      </ul>
      <Pager page={filter.page} total={total} params={params} />
    </div>
  );
}

function pretty(detail: string) {
  try {
    return JSON.stringify(JSON.parse(detail), null, 2);
  } catch {
    return detail;
  }
}
