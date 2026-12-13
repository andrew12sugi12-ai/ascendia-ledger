"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { recordLandedCostAction } from "@/server/actions/landed-cost.actions";
import { ppnOn } from "@/lib/company";
import { formatIDR } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type Line = {
  id: string;
  sku: string;
  name: string;
  lineValue: number;
  purchasedQty: number;
  onHand: number;
  unitCost: number;
};

type Option = { id: string; label: string };

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

export function LandedCostForm({
  purchaseId,
  lines,
  offsetAccounts,
}: {
  purchaseId: string;
  lines: Line[];
  offsetAccounts: Option[];
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.landedCost;

  const [selected, setSelected] = useState<Record<string, boolean>>(
    Object.fromEntries(lines.map((l) => [l.id, true]))
  );
  const [freight, setFreight] = useState<number>(0);
  const [insurance, setInsurance] = useState<number>(0);
  const [beaMasuk, setBeaMasuk] = useState<number>(0);
  const [ppnImpor, setPpnImpor] = useState<number>(0);
  const [offsetAccountId, setOffsetAccountId] = useState<string>("");

  // The import cost stack, built up from the supplier's FOB price:
  //   Goods (FOB) + Freight + Insurance = CIF
  //   CIF + Bea Masuk                   = Nilai Impor   (the PPN base)
  // freight + insurance + bea masuk are all costs of the goods, so all three
  // are allocated into inventory. PPN Impor is 11% of Nilai Impor.
  const goodsFob = lines.reduce((s, l) => s + l.lineValue, 0);
  const cif = round2(goodsFob + (freight || 0) + (insurance || 0));
  const nilaiImpor = round2(cif + (beaMasuk || 0));
  const allocatable = round2((freight || 0) + (insurance || 0) + (beaMasuk || 0));
  const suggestedPpn = ppnOn(nilaiImpor);
  const [date, setDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [memo, setMemo] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const offsetItems = Object.fromEntries(offsetAccounts.map((a) => [a.id, a.label]));

  // Client-side preview (the server recomputes authoritatively on submit).
  const preview = useMemo(() => {
    const chosen = lines.filter((l) => selected[l.id]);
    const totalValue = chosen.reduce((s, l) => s + l.lineValue, 0);
    const total = allocatable;
    if (chosen.length === 0 || totalValue <= 0 || total <= 0) {
      return { rows: [], totalToInventory: 0, totalToCOGS: 0 };
    }
    let allocatedSoFar = 0;
    const rows = chosen.map((l, idx) => {
      const allocated =
        idx === chosen.length - 1
          ? round2(total - allocatedSoFar)
          : round2((total * l.lineValue) / totalValue);
      allocatedSoFar += allocated;
      const unsoldFraction = l.purchasedQty > 0 ? Math.min(1, l.onHand / l.purchasedQty) : 0;
      const toInventory = round2(allocated * unsoldFraction);
      const toCOGS = round2(allocated - toInventory);
      const newUnitCost =
        l.onHand > 0 && toInventory > 0
          ? round2((l.onHand * l.unitCost + toInventory) / l.onHand)
          : l.unitCost;
      return { ...l, allocated, toInventory, toCOGS, newUnitCost };
    });
    return {
      rows,
      totalToInventory: round2(rows.reduce((s, r) => s + r.toInventory, 0)),
      totalToCOGS: round2(rows.reduce((s, r) => s + r.toCOGS, 0)),
    };
  }, [lines, selected, allocatable]);

  async function onSubmit() {
    const selectedLineIds = lines.filter((l) => selected[l.id]).map((l) => l.id);
    if (allocatable > 0 && selectedLineIds.length === 0) return toast.error(t.noLinesSelected);
    setIsSubmitting(true);
    try {
      await recordLandedCostAction({
        purchaseId,
        selectedLineIds,
        freight,
        insurance,
        beaMasuk,
        ppnImpor,
        offsetAccountId,
        date: new Date(date),
        reference,
        memo,
      });
      toast.success(t.recorded);
      router.push(`/purchases/${purchaseId}`);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : dict.common.somethingWentWrong);
    } finally {
      setIsSubmitting(false);
    }
  }

  const canSubmit = !isSubmitting && (allocatable > 0 || ppnImpor > 0) && !!offsetAccountId;

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-sm text-muted-foreground">{t.help}</p>

      <div className="grid items-start gap-6 lg:grid-cols-5">
        {/* Inputs */}
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardHeader>
              <CardTitle>{t.chargesTitle}</CardTitle>
              <CardDescription>{t.chargesDesc}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t.freight}</Label>
                <CurrencyInput value={freight} onValueChange={(v) => setFreight(v ?? 0)} />
                <p className="text-xs text-muted-foreground">{t.freightHint}</p>
              </div>
              <div className="space-y-1.5">
                <Label>{t.insurance}</Label>
                <CurrencyInput value={insurance} onValueChange={(v) => setInsurance(v ?? 0)} />
                <p className="text-xs text-muted-foreground">{t.insuranceHint}</p>
              </div>
              <div className="space-y-1.5">
                <Label>{t.beaMasuk}</Label>
                <CurrencyInput value={beaMasuk} onValueChange={(v) => setBeaMasuk(v ?? 0)} />
                <p className="text-xs text-muted-foreground">{t.beaMasukHint}</p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label>{t.ppnImpor}</Label>
                  {suggestedPpn > 0 && (
                    <button
                      type="button"
                      className="shrink-0 text-xs font-medium text-primary hover:underline"
                      onClick={() => setPpnImpor(suggestedPpn)}
                    >
                      {t.ppnImporApply}: {formatIDR(suggestedPpn)}
                    </button>
                  )}
                </div>
                <CurrencyInput value={ppnImpor} onValueChange={(v) => setPpnImpor(v ?? 0)} />
                <p className="text-xs text-muted-foreground">{t.ppnImporHint}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t.paymentTitle}</CardTitle>
              <CardDescription>{t.paymentDesc}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>{t.offsetAccount}</Label>
                <Select
                  items={offsetItems}
                  value={offsetAccountId}
                  onValueChange={(v) => setOffsetAccountId(v ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Kas / Bank / Hutang" />
                  </SelectTrigger>
                  <SelectContent>
                    {offsetAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>{dict.common.date}</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>{t.reference}</Label>
                <Input value={reference} onChange={(e) => setReference(e.target.value)} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Live cost stack + total (pinned alongside the inputs) */}
        <Card className="lg:sticky lg:top-6 lg:col-span-2">
          <CardHeader>
            <CardTitle>{t.stackTitle}</CardTitle>
            <CardDescription>{t.stackDesc}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <Row label={t.goodsFob} value={goodsFob} muted />
            <Row label={`+ ${t.freight}`} value={freight} muted />
            <Row label={`+ ${t.insurance}`} value={insurance} muted />
            <Separator />
            <Row label={`= ${t.cif}`} value={cif} medium />
            <Row label={`+ ${t.beaMasuk}`} value={beaMasuk} muted />
            <Separator />
            <Row label={`= ${t.nilaiImpor}`} value={nilaiImpor} semibold />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{t.ppnImporBase}</span>
              <span>{formatIDR(suggestedPpn)}</span>
            </div>
            <Separator />
            <Row label={t.importCosts} value={allocatable} muted />
            <Row label={t.ppnImpor} value={ppnImpor} muted />
            <div className="mt-1 flex items-baseline justify-between rounded-md bg-muted/50 px-3 py-2">
              <span className="font-medium">{t.offsetTotal}</span>
              <span className="text-lg font-semibold tabular-nums">{formatIDR(allocatable + ppnImpor)}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Allocation of the import costs into product cost */}
      <Card>
        <CardHeader>
          <CardTitle>{t.applyToProducts}</CardTitle>
          <CardDescription>{t.allocationDesc}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>{dict.products.sku}</TableHead>
                  <TableHead className="text-right">{t.inStock}/{t.purchased}</TableHead>
                  <TableHead className="text-right">{t.allocated}</TableHead>
                  <TableHead className="text-right">{t.toCOGS}</TableHead>
                  <TableHead className="text-right">{t.toInventory}</TableHead>
                  <TableHead className="text-right">{t.newUnitCost}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => {
                  const row = preview.rows.find((r) => r.id === l.id);
                  return (
                    <TableRow key={l.id} className={selected[l.id] ? "" : "opacity-50"}>
                      <TableCell>
                        <input
                          type="checkbox"
                          className="size-4 accent-primary"
                          checked={!!selected[l.id]}
                          onChange={(e) =>
                            setSelected((s) => ({ ...s, [l.id]: e.target.checked }))
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{l.name}</div>
                        <div className="font-mono text-xs text-muted-foreground">{l.sku}</div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {l.onHand} / {l.purchasedQty}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row ? formatIDR(row.allocated) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{row ? formatIDR(row.toCOGS) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">{row ? formatIDR(row.toInventory) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {row && row.newUnitCost !== l.unitCost ? (
                          <span className="font-medium text-primary">{formatIDR(row.newUnitCost)}</span>
                        ) : (
                          formatIDR(l.unitCost)
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              {preview.rows.length > 0 && (
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={4} className="text-right font-medium">{dict.common.total}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(preview.totalToCOGS)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatIDR(preview.totalToInventory)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="flex gap-2">
        <Button onClick={onSubmit} disabled={!canSubmit}>
          {isSubmitting ? dict.common.saving : t.record}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => router.push(`/purchases/${purchaseId}`)}
        >
          {dict.common.cancel}
        </Button>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  muted,
  medium,
  semibold,
}: {
  label: string;
  value: number;
  muted?: boolean;
  medium?: boolean;
  semibold?: boolean;
}) {
  return (
    <div className="flex justify-between">
      <span className={muted ? "text-muted-foreground" : medium ? "font-medium" : semibold ? "font-semibold" : ""}>
        {label}
      </span>
      <span className={`tabular-nums ${semibold ? "font-semibold" : medium ? "font-medium" : ""}`}>
        {formatIDR(value)}
      </span>
    </div>
  );
}
