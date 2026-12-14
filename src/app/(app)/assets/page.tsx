import Link from "next/link";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listFixedAssets } from "@/server/services/fixed-assets.service";
import { formatIDR } from "@/lib/currency";
import { LinkButton } from "@/components/ui/link-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function AssetsPage() {
  const dict = await getDict();
  const t = dict.assets;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";
  const assets = await listFixedAssets();

  const statusLabel: Record<string, string> = {
    ACTIVE: t.statusActive,
    FULLY_DEPRECIATED: t.statusFullyDepreciated,
    DISPOSED: t.statusDisposed,
  };
  const totalCost = assets.reduce((s, a) => s + a.cost, 0);
  const totalAccum = assets.reduce((s, a) => s + a.accumulatedDepreciation, 0);
  const totalBook = assets.reduce((s, a) => s + a.bookValue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        {canManage && <LinkButton href="/assets/new">{t.newAsset}</LinkButton>}
      </div>

      {assets.length === 0 ? (
        <div className="rounded-xl border bg-card p-10 text-center">
          <p className="font-medium">{t.empty}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t.emptyHint}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.name}</TableHead>
                <TableHead className="text-right">{t.cost}</TableHead>
                <TableHead className="text-right">{t.accumulatedDepreciation}</TableHead>
                <TableHead className="text-right">{t.bookValue}</TableHead>
                <TableHead>{t.status}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assets.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>
                    <Link href={`/assets/${a.id}`} className="block font-medium hover:underline">{a.name}</Link>
                    <span className="text-xs text-muted-foreground">
                      {a.category || a.assetAccount.name}
                      {a.dueCount > 0 ? "" : ""}
                    </span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(a.cost)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(a.accumulatedDepreciation)}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatIDR(a.bookValue)}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <Badge variant={a.status === "ACTIVE" ? "secondary" : "outline"}>
                        {statusLabel[a.status] ?? a.status}
                      </Badge>
                      {a.dueCount > 0 && (
                        <Badge variant="destructive" className="text-[10px]">
                          {a.dueCount} {t.dueBadge}
                        </Badge>
                      )}
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="font-medium">{dict.common.total}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalCost)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalAccum)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(totalBook)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      )}
    </div>
  );
}
