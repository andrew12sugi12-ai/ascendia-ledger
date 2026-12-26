import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/link-button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { getDict } from "@/lib/i18n/server";
import { listFixedAssets } from "@/server/services/fixed-assets.service";

export default async function AssetsPage() {
  const [dict, assets] = await Promise.all([getDict(), listFixedAssets()]);
  const t = dict.assets;
  // What was sold or scrapped is no longer in the books.
  const owned = assets.filter((a) => a.status !== "DISPOSED");
  const total = (key: "cost" | "accumulatedDepreciation" | "bookValue") =>
    formatIDR(owned.reduce((sum, a) => sum + a[key], 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
          <p className="text-sm text-muted-foreground">{t.subtitle}</p>
        </div>
        <LinkButton href="/assets/new">{t.newAsset}</LinkButton>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t.name}</TableHead>
            <TableHead className="hidden text-right md:table-cell">{t.cost}</TableHead>
            <TableHead className="hidden text-right md:table-cell">
              {t.accumulatedDepreciation}
            </TableHead>
            <TableHead className="text-right">{t.bookValue}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {assets.map((a) => {
            const gone = a.status === "DISPOSED";
            return (
              <TableRow key={a.id} className={gone ? "text-muted-foreground" : undefined}>
                <TableCell className="whitespace-normal">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/assets/${a.id}`}
                      className="font-medium underline-offset-2 hover:underline"
                    >
                      {a.name}
                    </Link>
                    {a.status !== "ACTIVE" && (
                      <Badge variant="outline">{dict.assetStatuses[a.status]}</Badge>
                    )}
                    {a.dueCount > 0 && (
                      <Badge variant="destructive">{fill(t.dueCount, { n: a.dueCount })}</Badge>
                    )}
                  </div>
                  <span className="block text-xs text-muted-foreground">
                    {a.category || a.assetAccount.name}
                  </span>
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatIDR(a.cost)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatIDR(a.accumulatedDepreciation)}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {gone ? "—" : formatIDR(a.bookValue)}
                </TableCell>
              </TableRow>
            );
          })}
          {assets.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                {t.empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
        {owned.length > 0 && (
          <TableFooter>
            <TableRow className="[&_td]:tabular-nums">
              <TableCell>{dict.common.total}</TableCell>
              <TableCell className="hidden text-right md:table-cell">{total("cost")}</TableCell>
              <TableCell className="hidden text-right md:table-cell">
                {total("accumulatedDepreciation")}
              </TableCell>
              <TableCell className="text-right">{total("bookValue")}</TableCell>
            </TableRow>
          </TableFooter>
        )}
      </Table>
    </div>
  );
}
