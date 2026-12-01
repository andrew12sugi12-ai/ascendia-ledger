import Link from "next/link";
import { PackageCheck, Truck, Undo2, Boxes } from "lucide-react";
import { getDict } from "@/lib/i18n/server";
import { warehouseCounts } from "@/server/services/warehouse.service";
import { Card, CardContent } from "@/components/ui/card";

export default async function WarehousePage() {
  const dict = await getDict();
  const t = dict.warehouse;
  const { toReceive, toDeliver, returnsToReceive } = await warehouseCounts();

  const tiles = [
    { href: "/warehouse/receiving", label: t.toReceive, count: toReceive, icon: PackageCheck },
    { href: "/warehouse/deliveries", label: t.toDeliver, count: toDeliver, icon: Truck },
    { href: "/warehouse/returns", label: t.openReturns, count: returnsToReceive, icon: Undo2 },
    { href: "/warehouse/stock", label: t.quickStock, count: null, icon: Boxes },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <Link key={tile.href} href={tile.href}>
              <Card className="transition-colors hover:border-primary/50">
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
