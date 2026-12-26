import { ConfirmButton } from "@/components/admin/confirm-button";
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
import { getDict } from "@/lib/i18n/server";
import { deleteAssemblyAction } from "@/server/actions/assembly.actions";
import { listAssemblyOrders } from "@/server/services/assembly.service";

const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export default async function AssemblyPage() {
  const [dict, orders] = await Promise.all([getDict(), listAssemblyOrders()]);
  const t = dict.assembly;

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="max-w-2xl text-sm text-muted-foreground">{t.help}</p>
        </div>
        <LinkButton href="/warehouse/assembly/new">{t.newBuild}</LinkButton>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden sm:table-cell">{dict.common.date}</TableHead>
            <TableHead>{t.bike}</TableHead>
            <TableHead className="text-right">{dict.common.quantity}</TableHead>
            <TableHead className="hidden text-right lg:table-cell">{t.reworkCount}</TableHead>
            <TableHead className="hidden text-right sm:table-cell">{t.laborCost}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => {
            const date = o.date.toLocaleDateString("id-ID");
            return (
              <TableRow key={o.id}>
                <TableCell className="hidden sm:table-cell">{date}</TableCell>
                <TableCell className="whitespace-normal">
                  {o.bike.name}
                  <span className="block text-xs text-muted-foreground">
                    <span className="font-mono">{o.number}</span>
                    <span className="sm:hidden"> · {date}</span>
                    {o.note && ` · ${o.note}`}
                  </span>
                </TableCell>
                <TableCell className="text-right tabular-nums">{qty(Number(o.quantity))}</TableCell>
                <TableCell className="hidden text-right text-muted-foreground tabular-nums lg:table-cell">
                  {o.reworkCount || "—"}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums sm:table-cell">
                  {formatIDR(o.laborCost)}
                </TableCell>
                <TableCell className="text-right">
                  <ConfirmButton
                    label={t.cancelBuild}
                    title={t.cancelBuildTitle}
                    description={`${o.number}: ${qty(Number(o.quantity))} × ${o.bike.name}`}
                    body={t.cancelBuildBody}
                    done={t.cancelBuildDone}
                    action={deleteAssemblyAction.bind(null, o.id)}
                  />
                </TableCell>
              </TableRow>
            );
          })}
          {orders.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                {t.noBuilds}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
