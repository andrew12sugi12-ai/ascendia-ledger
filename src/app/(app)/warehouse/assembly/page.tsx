import { getDict } from "@/lib/i18n/server";
import { listAssemblyOrders } from "@/server/services/assembly.service";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function fmtQty(n: number) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 }).format(n);
}

export default async function AssemblyPage() {
  const dict = await getDict();
  const t = dict.assembly;
  const orders = await listAssemblyOrders();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.help}</p>
        </div>
        <LinkButton href="/warehouse/assembly/new">{t.newBuild}</LinkButton>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.number}</TableHead>
            <TableHead>{dict.common.date}</TableHead>
            <TableHead>{t.bike}</TableHead>
            <TableHead className="text-right">{t.quantity}</TableHead>
            <TableHead className="text-right">{t.reworkCount}</TableHead>
            <TableHead className="text-right">{t.laborCost}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id}>
              <TableCell className="font-mono text-xs">{o.number}</TableCell>
              <TableCell>{new Date(o.date).toLocaleDateString("id-ID")}</TableCell>
              <TableCell>
                <span className="font-mono text-xs text-muted-foreground">{o.bike.sku}</span> {o.bike.name}
              </TableCell>
              <TableCell className="text-right">{fmtQty(Number(o.quantity))}</TableCell>
              <TableCell className="text-right text-muted-foreground">
                {o.reworkCount > 0 ? o.reworkCount : "—"}
              </TableCell>
              <TableCell className="text-right">{formatIDR(o.laborCost)}</TableCell>
            </TableRow>
          ))}
          {orders.length === 0 && (
            <TableRow>
              <TableCell colSpan={6} className="text-center text-muted-foreground">
                {t.noBuilds}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
