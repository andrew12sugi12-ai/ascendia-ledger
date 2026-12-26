import Link from "next/link";
import { PackageCheck, Truck, Undo2, Boxes, Hammer, Wallet, CheckCircle2, ListChecks } from "lucide-react";
import { getDict } from "@/lib/i18n/server";
import { warehouseCounts } from "@/server/services/warehouse.service";
import { Card, CardContent } from "@/components/ui/card";

export default async function WarehousePage() {
  const dict = await getDict();
  const t = dict.warehouse;
  const { toReceive, toDeliver, returnsToReceive, assembledBikes, stockSkus } =
    await warehouseCounts();

  // Action tiles first (things with a pending count), then the reference tiles.
  const tiles = [
    { href: "/warehouse/receiving", label: t.toReceive, count: toReceive, icon: PackageCheck, accent: true },
    { href: "/warehouse/deliveries", label: t.toDeliver, count: toDeliver, icon: Truck, accent: true },
    { href: "/warehouse/returns", label: t.openReturns, count: returnsToReceive, icon: Undo2, accent: true },
    { href: "/warehouse/assembly", label: dict.assembly.title, count: assembledBikes, icon: Hammer, accent: false },
    { href: "/warehouse/stock", label: t.quickStock, count: stockSkus, icon: Boxes, accent: false },
    { href: "/warehouse/expenses", label: dict.expenseReq.title, count: null, icon: Wallet, accent: false },
  ];

  const openTasks = toReceive + toDeliver + returnsToReceive;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <div
        className={
          "flex items-center gap-3 rounded-xl border p-4 " +
          (openTasks > 0 ? "border-primary/40 bg-primary/5" : "bg-card")
        }
      >
        <div
          className={
            "flex size-11 shrink-0 items-center justify-center rounded-lg " +
            (openTasks > 0 ? "bg-primary/10 text-primary" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400")
          }
        >
          {openTasks > 0 ? <ListChecks className="size-5" /> : <CheckCircle2 className="size-5" />}
        </div>
        <div>
          <p className="text-lg font-semibold leading-tight">
            {openTasks > 0 ? t.queueSummary.replace("{n}", String(openTasks)) : t.queueEmpty}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          const highlight = tile.accent && (tile.count ?? 0) > 0;
          return (
            <Link key={tile.href} href={tile.href}>
              <Card className={"h-full transition-colors hover:border-primary/50" + (highlight ? " border-primary/40" : "")}>
                <CardContent className="flex items-center gap-4 p-5">
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" />
                  </div>
                  <div className="min-w-0">
                    {tile.count !== null && (
                      <p className="text-2xl font-semibold leading-none">{tile.count}</p>
                    )}
                    <p className="truncate text-sm text-muted-foreground">{tile.label}</p>
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
