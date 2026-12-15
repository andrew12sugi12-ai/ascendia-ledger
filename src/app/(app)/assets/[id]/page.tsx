import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getFixedAsset } from "@/server/services/fixed-assets.service";
import { listActiveAccounts } from "@/server/services/accounts.service";
import { formatIDR } from "@/lib/currency";
import { Badge } from "@/components/ui/badge";
import { RecordDepreciationButton } from "@/components/assets/record-depreciation";
import { AssetActions } from "@/components/assets/asset-actions";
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

  const [asset, accounts] = await Promise.all([getFixedAsset(id), listActiveAccounts()]);
  if (!asset) notFound();

  const now = new Date();
  const cost = Number(asset.acquisitionCost);
  const postedDep = asset.entries.filter((e) => e.status === "POSTED").reduce((s, e) => s + Number(e.amount), 0);
  const impairment = asset.events
    .filter((e) => e.type === "REVALUATION" && e.resultAmount != null && Number(e.resultAmount) < 0)
    .reduce((s, e) => s - Number(e.resultAmount), 0);
  const accumulated = Math.round((postedDep + impairment) * 100) / 100;
  const bookValue = Math.round((cost - accumulated) * 100) / 100;

  const pick = (a: { id: string; code: string; name: string }) => ({ id: a.id, code: a.code, name: a.name });
  const cashBankAccounts = accounts.filter((a) => a.type === "ASSET" && a.code.startsWith("10")).map(pick);
  const fundingAccounts = accounts.filter((a) => (a.type === "ASSET" && a.code.startsWith("10")) || a.type === "LIABILITY").map(pick);

  const methodLabel: Record<string, string> = { STRAIGHT_LINE: t.methodStraightLine, DECLINING_BALANCE: t.methodDeclining };
  const statusLabel: Record<string, string> = {
    ACTIVE: t.statusActive, FULLY_DEPRECIATED: t.statusFullyDepreciated, DISPOSED: t.statusDisposed,
  };
  const eventLabel: Record<string, string> = {
    DISPOSAL: t.evDisposal, IMPROVEMENT: t.evImprovement, REVALUATION: t.evRevaluation,
  };

  const facts: { label: string; value: string }[] = [
    { label: t.acquisitionCost, value: formatIDR(cost) },
    { label: t.accumulatedDepreciation, value: formatIDR(accumulated) },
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
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <Badge variant={asset.status === "ACTIVE" ? "secondary" : "outline"}>
            {statusLabel[asset.status] ?? asset.status}
          </Badge>
          {canManage && asset.status !== "DISPOSED" && (
            <AssetActions assetId={asset.id} bookValue={bookValue} cashBankAccounts={cashBankAccounts} fundingAccounts={fundingAccounts} />
          )}
        </div>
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

      {asset.events.length > 0 && (
        <div>
          <h2 className="mb-2 text-sm font-semibold">{t.eventsTitle}</h2>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.eventDate}</TableHead>
                  <TableHead>{t.eventType}</TableHead>
                  <TableHead className="text-right">{t.eventAmount}</TableHead>
                  <TableHead className="text-right">{t.eventResult}</TableHead>
                  <TableHead>{t.notes}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {asset.events.map((ev) => {
                  const result = ev.resultAmount != null ? Number(ev.resultAmount) : null;
                  return (
                    <TableRow key={ev.id}>
                      <TableCell className="whitespace-nowrap">{ev.date.toLocaleDateString("id-ID")}</TableCell>
                      <TableCell>{eventLabel[ev.type] ?? ev.type}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatIDR(Number(ev.amount))}</TableCell>
                      <TableCell className={`text-right tabular-nums ${result == null ? "" : result >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                        {result == null ? "—" : `${result >= 0 ? "+" : "−"}${formatIDR(Math.abs(result))}`}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{ev.note || "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
