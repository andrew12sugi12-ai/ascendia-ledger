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

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-muted-foreground">{t.help}</p>

      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>{t.freight}</Label>
          <CurrencyInput value={freight} onValueChange={(v) => setFreight(v ?? 0)} />
          <p className="text-xs text-muted-foreground">{t.freightHint}</p>
        </div>
        <div className="space-y-2">
          <Label>{t.insurance}</Label>
          <CurrencyInput value={insurance} onValueChange={(v) => setInsurance(v ?? 0)} />
          <p className="text-xs text-muted-foreground">{t.insuranceHint}</p>
        </div>
        <div className="space-y-2">
          <Label>{t.beaMasuk}</Label>
          <CurrencyInput value={beaMasuk} onValueChange={(v) => setBeaMasuk(v ?? 0)} />
          <p className="text-xs text-muted-foreground">{t.beaMasukHint}</p>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>{t.ppnImpor}</Label>
            {suggestedPpn > 0 && (
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setPpnImpor(suggestedPpn)}
              >
                {t.ppnImporApply}: {formatIDR(suggestedPpn)}
              </button>
            )}
          </div>
          <CurrencyInput value={ppnImpor} onValueChange={(v) => setPpnImpor(v ?? 0)} />
          <p className="text-xs text-muted-foreground">{t.ppnImporHint}</p>
        </div>
        <div className="space-y-2">
          <Label>{dict.common.date}</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label>{t.offsetAccount}</Label>
          <Select
            items={offsetItems}
            value={offsetAccountId}
            onValueChange={(v) => setOffsetAccountId(v ?? "")}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Kas/Bank/Hutang" />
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
        <div className="space-y-2">
          <Label>{t.reference}</Label>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} />
        </div>
      </div>

      {/* FOB -> CIF -> Nilai Impor cost stack */}
      <div className="max-w-md space-y-1 rounded-lg border bg-muted/30 p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">{t.goodsFob}</span>
          <span>{formatIDR(goodsFob)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">+ {t.freight}</span>
          <span>{formatIDR(freight)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">+ {t.insurance}</span>
          <span>{formatIDR(insurance)}</span>
        </div>
        <div className="flex justify-between border-t pt-1 font-medium">
          <span>= {t.cif}</span>
          <span>{formatIDR(cif)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">+ {t.beaMasuk}</span>
          <span>{formatIDR(beaMasuk)}</span>
        </div>
        <div className="flex justify-between border-t pt-1 font-semibold">
          <span>= {t.nilaiImpor}</span>
          <span>{formatIDR(nilaiImpor)}</span>
        </div>
        <div className="flex justify-between text-muted-foreground">
          <span>{t.ppnImporBase}</span>
          <span>{formatIDR(suggestedPpn)}</span>
        </div>
      </div>

      <div className="space-y-2">
        <Label>{t.applyToProducts}</Label>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10" />
              <TableHead>{dict.products.sku}</TableHead>
              <TableHead>{dict.common.name}</TableHead>
              <TableHead className="text-right">{t.purchased}</TableHead>
              <TableHead className="text-right">{t.inStock}</TableHead>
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
                <TableRow key={l.id}>
                  <TableCell>
                    <input
                      type="checkbox"
                      checked={!!selected[l.id]}
                      onChange={(e) =>
                        setSelected((s) => ({ ...s, [l.id]: e.target.checked }))
                      }
                    />
                  </TableCell>
                  <TableCell className="font-mono">{l.sku}</TableCell>
                  <TableCell>{l.name}</TableCell>
                  <TableCell className="text-right">{l.purchasedQty}</TableCell>
                  <TableCell className="text-right">{l.onHand}</TableCell>
                  <TableCell className="text-right">{row ? formatIDR(row.allocated) : "—"}</TableCell>
                  <TableCell className="text-right">{row ? formatIDR(row.toCOGS) : "—"}</TableCell>
                  <TableCell className="text-right">{row ? formatIDR(row.toInventory) : "—"}</TableCell>
                  <TableCell className="text-right">
                    {row && row.newUnitCost !== l.unitCost ? (
                      <span className="font-medium">{formatIDR(row.newUnitCost)}</span>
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
                <TableCell colSpan={6}>{dict.common.total}</TableCell>
                <TableCell className="text-right">{formatIDR(preview.totalToCOGS)}</TableCell>
                <TableCell className="text-right">{formatIDR(preview.totalToInventory)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>

      {(allocatable > 0 || ppnImpor > 0) && (
        <p className="max-w-3xl text-sm">
          {t.offsetTotal}: <span className="font-semibold">{formatIDR(allocatable + ppnImpor)}</span>
          {ppnImpor > 0 && (
            <span className="text-muted-foreground">
              {" "}
              ({t.importCosts} {formatIDR(allocatable)} + {t.ppnImpor} {formatIDR(ppnImpor)})
            </span>
          )}
        </p>
      )}

      <div className="flex gap-2">
        <Button onClick={onSubmit} disabled={isSubmitting || (allocatable <= 0 && ppnImpor <= 0) || !offsetAccountId}>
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
