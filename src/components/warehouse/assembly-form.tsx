"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createAssemblyAction } from "@/server/actions/assembly.actions";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type AssemblyBike = {
  id: string;
  sku: string;
  name: string;
  commissionRate: number;
  quantityOnHand: number;
  unitCost: number;
  materialPerBike: number;
  maxBuildable: number;
  parts: {
    componentId: string;
    sku: string;
    name: string;
    perBike: number;
    avgCost: number;
    onHand: number;
    lineCost: number;
  }[];
};

export function AssemblyForm({ bikes }: { bikes: AssemblyBike[] }) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.assembly;

  const [bikeId, setBikeId] = useState(bikes[0]?.id ?? "");
  const [qtyStr, setQtyStr] = useState("1");
  const [reworkStr, setReworkStr] = useState("0");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const bike = useMemo(() => bikes.find((b) => b.id === bikeId), [bikes, bikeId]);
  const qty = Number(qtyStr) || 0;

  const unitCost = bike ? bike.materialPerBike + bike.commissionRate : 0;
  const totalMaterial = bike ? bike.materialPerBike * qty : 0;
  const totalLabor = bike ? bike.commissionRate * qty : 0;
  const totalValue = totalMaterial + totalLabor;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bike) {
      toast.error(t.pickBike);
      return;
    }
    if (qty <= 0) {
      toast.error(t.qtyRequired);
      return;
    }
    setBusy(true);
    const res = await createAssemblyAction({
      bikeId: bike.id,
      quantity: qty,
      reworkCount: Number(reworkStr) || 0,
      note: note.trim() || undefined,
    });
    setBusy(false);
    if (res.ok) {
      toast.success(t.built.replace("{number}", res.number));
      router.push("/warehouse/assembly");
      router.refresh();
    } else {
      toast.error(res.error);
    }
  }

  if (bikes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t.noBikes}</p>;
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-5">
      <div className="space-y-1.5">
        <Label>{t.bike}</Label>
        <Select
          items={Object.fromEntries(bikes.map((b) => [b.id, `${b.sku} — ${b.name}`]))}
          value={bikeId}
          onValueChange={(v) => setBikeId(v ?? "")}
        >
          <SelectTrigger className="w-full">
            <SelectValue placeholder={t.pickBike} />
          </SelectTrigger>
          <SelectContent>
            {bikes.map((b) => (
              <SelectItem key={b.id} value={b.id}>
                {b.sku} — {b.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {bike && (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.component}</TableHead>
                  <TableHead className="text-right">{t.perBike}</TableHead>
                  <TableHead className="text-right">{t.onHand}</TableHead>
                  <TableHead className="text-right">{t.needed}</TableHead>
                  <TableHead className="text-right">{t.lineCost}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bike.parts.map((p) => {
                  const needed = p.perBike * qty;
                  const short = needed > p.onHand;
                  return (
                    <TableRow key={p.componentId}>
                      <TableCell>
                        <span className="font-mono text-xs text-muted-foreground">{p.sku}</span> {p.name}
                      </TableCell>
                      <TableCell className="text-right">{p.perBike}</TableCell>
                      <TableCell className="text-right">{p.onHand}</TableCell>
                      <TableCell className={"text-right " + (short ? "text-destructive font-medium" : "")}>
                        {needed}
                      </TableCell>
                      <TableCell className="text-right">{formatIDR(p.lineCost)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t.quantity}</Label>
              <Input
                type="number"
                min="1"
                step="any"
                value={qtyStr}
                onChange={(e) => setQtyStr(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t.maxBuildable.replace("{n}", String(bike.maxBuildable))}
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>
                {t.reworkCount} <span className="text-muted-foreground">({dict.common.optional})</span>
              </Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={reworkStr}
                onChange={(e) => setReworkStr(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t.reworkHelp}</p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>
              {t.note} <span className="text-muted-foreground">({dict.common.optional})</span>
            </Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>

          <dl className="space-y-1 rounded-md bg-muted/40 p-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t.materialCost}</dt>
              <dd className="tabular-nums">{formatIDR(totalMaterial)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                {t.laborCost} ({formatIDR(bike.commissionRate)}/unit)
              </dt>
              <dd className="tabular-nums">{formatIDR(totalLabor)}</dd>
            </div>
            <div className="flex justify-between border-t pt-1 font-medium">
              <dt>{t.totalValue}</dt>
              <dd className="tabular-nums">{formatIDR(totalValue)}</dd>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <dt>{t.perUnitCost}</dt>
              <dd className="tabular-nums">{formatIDR(unitCost)}</dd>
            </div>
          </dl>
        </>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={busy || !bike}>
          {busy ? dict.common.saving : t.build}
        </Button>
        <Button type="button" variant="outline" onClick={() => router.push("/warehouse/assembly")}>
          {dict.common.cancel}
        </Button>
      </div>
    </form>
  );
}
