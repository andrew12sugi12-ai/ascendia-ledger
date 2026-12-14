import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getFixedAsset } from "@/server/services/fixed-assets.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { RecordDepreciationButton } from "@/components/assets/record-depreciation";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dict = await getDict();
  const t = dict.assets;
  const session = await auth();
  const role = session?.user.role;
  const canManage = role === "ADMIN" || role === "BOOKKEEPER";

  const asset = await getFixedAsset(id);
  if (!asset) notFound();

  const now = new Date();
  const cost = Number(asset.acquisitionCost);
  const postedDep = asset.entries.filter((e) => e.status === "POSTED").reduce((s, e) => s + Number(e.amount), 0);
  const bookValue = Math.round((cost - postedDep) * 100) / 100;

  const methodLabel: Record<string, string> = { STRAIGHT_LINE: t.methodStraightLine, DECLINING_BALANCE: t.methodDeclining };
  const statusLabel: Record<string, string> = {
    ACTIVE: t.statusActive, FULLY_DEPRECIATED: t.statusFullyDepreciated, DISPOSED: t.statusDisposed,
  };

  const facts: { label: string; value: string }[] = [
    { label: t.acquisitionCost, value: formatIDR(cost) },
    { label: t.accumulatedDepreciation, value: formatIDR(Math.round(postedDep * 100) / 100) },
    { label: t.bookValue, value: formatIDR(bookValue) },
    { label: t.salvageValue, value: formatIDR(Number(asset.salvageValue)) },
    { label: t.method, value: (methodLabel[asset.method] ?? "").split(" (")[0] },
    { label: t.usefulLifeMonths, value: `${asset.usefulLifeMonths}` },
    { label: t.acquisitionDate, value: asset.acquisitionDate.toLocaleDateString("id-ID") },
    { label: t.assetAccount, value: `${asset.assetAccount.code} · ${asset.assetAccount.name}` },
  ];

  const totalDep = asset.entries.reduce((s, e) => s + Number(e.amount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href="/assets" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" /> {t.backToAssets}
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">{asset.name}</h1>
          <p className="text-sm text-muted-foreground">
            {asset.category || ""}{asset.reference ? ` · ${asset.reference}` : ""}
          </p>
        </div>
        <Badge variant={asset.status === "ACTIVE" ? "secondary" : "outline"}>
          {statusLabel[asset.status] ?? asset.status}
        </Badge>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map((f) => (
          <div key={f.label} className="rounded-lg border bg-card p-3">
            <p className="text-xs text-muted-foreground">{f.label}</p>
            <p className="mt-0.5 text-sm font-medium tabular-nums">{f.value}</p>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-2 text-sm font-semibold">{t.scheduleTitle}</h2>
        <div className="overflow-x-auto rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">{t.colSeq}</TableHead>
                <TableHead>{t.colPeriod}</TableHead>
                <TableHead className="text-right">{t.colAmount}</TableHead>
                <TableHead className="text-right">{t.colBookValue}</TableHead>
                <TableHead>{t.status}</TableHead>
                <TableHead className="text-right"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {asset.entries.map((e) => {
                const isDue = e.status !== "POSTED" && e.periodDate <= now && Number(e.amount) > 0;
                return (
                  <TableRow key={e.id}>
                    <TableCell className="tabular-nums text-muted-foreground">{e.sequence}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {e.periodDate.toLocaleDateString("id-ID", { month: "short", year: "numeric" })}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(e.amount))}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(Number(e.bookValueAfter))}</TableCell>
                    <TableCell>
                      {e.status === "POSTED" ? (
                        <Badge variant="outline">{t.entryPosted}</Badge>
                      ) : isDue ? (
                        <Badge variant="destructive">{t.entryDue}</Badge>
                      ) : (
                        <Badge variant="secondary">{t.entryPending}</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {e.status === "POSTED" ? (
                        <span className="text-xs text-muted-foreground">{e.postedAt?.toLocaleDateString("id-ID")}</span>
                      ) : canManage && Number(e.amount) > 0 ? (
                        <RecordDepreciationButton
                          entryId={e.id}
                          sequence={e.sequence}
                          amount={Number(e.amount)}
                          periodDate={e.periodDate.toISOString().slice(0, 10)}
                        />
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="text-right font-medium">{dict.common.total}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatIDR(Math.round(totalDep * 100) / 100)}</TableCell>
                <TableCell colSpan={3} />
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </div>
    </div>
  );
}
