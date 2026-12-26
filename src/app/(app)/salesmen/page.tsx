import { auth } from "@/auth";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { deleteSalesmanAction } from "@/server/actions/salesmen.actions";
import { listSalesmen } from "@/server/services/salesmen.service";

export default async function SalesmenPage() {
  const [dict, session, salesmen] = await Promise.all([getDict(), auth(), listSalesmen()]);
  const t = dict.salesmen;
  const isAdmin = session?.user.role === "ADMIN";

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.nav.salesmen}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <LinkButton href="/salesmen/new">{t.newSalesman}</LinkButton>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{dict.common.name}</TableHead>
            <TableHead className="text-right">{t.monthlyTarget}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {salesmen.map((s) => (
            <TableRow key={s.id}>
              <TableCell className="whitespace-normal">
                <span className="font-medium">{s.name}</span>
                {!s.isActive && (
                  <Badge variant="secondary" className="ml-2">
                    {dict.common.inactive}
                  </Badge>
                )}
                <span className="block text-xs text-muted-foreground">
                  {[s.phone, fill(t.tokoCount, { n: s._count.customers })]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {Number(s.monthlyTarget) > 0 ? (
                  formatIDR(s.monthlyTarget)
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <LinkButton href={`/salesmen/${s.id}/edit`} variant="outline" size="xs">
                    {dict.common.edit}
                  </LinkButton>
                  {isAdmin && (
                    <ConfirmDeleteButton
                      action={deleteSalesmanAction.bind(null, s.id)}
                      description={s.name}
                      size="xs"
                    />
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
          {salesmen.length === 0 && (
            <TableRow>
              <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                {t.noSalesmen}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
