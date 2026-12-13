"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Plus } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { createDraftOrderAction } from "@/server/actions/orders.actions";
import { formatIDR } from "@/lib/currency";
import { ppnOn } from "@/lib/company";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type CustomerOpt = { id: string; label: string };
type SalesmanOpt = { id: string; label: string };
type ProductOpt = {
  id: string;
  sku: string;
  name: string;
  unitPrice: number;
  available: number;
};

type Line = { productId: string; quantity: number; unitPrice: number };

export function SalesmanOrderForm({
  customers,
  products,
  salesmen,
}: {
  customers: CustomerOpt[];
  products: ProductOpt[];
  salesmen: SalesmanOpt[];
}) {
  const router = useRouter();
  const { dict } = useI18n();
  const t = dict.salesman;
  const NONE = "__none__";

  const [customerId, setCustomerId] = useState("");
  const [salesmanId, setSalesmanId] = useState("");
  const [reference, setReference] = useState("");
  const [isPpn, setIsPpn] = useState(false);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: 1, unitPrice: 0 }]);
  const [busy, setBusy] = useState(false);

  const productById = Object.fromEntries(products.map((p) => [p.id, p]));
  const productItems = Object.fromEntries(products.map((p) => [p.id, `${p.sku} — ${p.name}`]));
  const customerItems = Object.fromEntries(customers.map((c) => [c.id, c.label]));
  const salesmanItems = {
    [NONE]: t.noSalesman,
    ...Object.fromEntries(salesmen.map((s) => [s.id, s.label])),
  };

  const total = lines.reduce((s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPrice) || 0), 0);
  const ppn = isPpn ? ppnOn(total) : 0;
  const grandTotal = total + ppn;

  function setLine(i: number, patch: Partial<Line>) {
    setLines((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  function onPickProduct(i: number, productId: string) {
    const p = productById[productId];
    setLine(i, { productId, unitPrice: p ? p.unitPrice : 0 });
  }

  const overStock = lines.some((l) => {
    const p = productById[l.productId];
    return p ? Number(l.quantity) > p.available : false;
  });
  const canSubmit =
    !!customerId &&
    lines.length > 0 &&
    lines.every((l) => l.productId && Number(l.quantity) > 0) &&
    !overStock &&
    !busy;

  async function onSubmit() {
    setBusy(true);
    try {
      const res = await createDraftOrderAction({
        customerId,
        salesmanId: salesmanId || null,
        reference: reference || null,
        isPpn,
        lines: lines.map((l) => ({
          productId: l.productId,
          quantity: Number(l.quantity),
          unitPrice: Number(l.unitPrice),
        })),
      });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(t.orderSubmitted);
      setCustomerId("");
      setSalesmanId("");
      setReference("");
      setIsPpn(false);
      setLines([{ productId: "", quantity: 1, unitPrice: 0 }]);
      router.refresh();
    } catch {
      toast.error(dict.common.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5 rounded-lg border p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label>{t.customer}</Label>
          <Select items={customerItems} value={customerId} onValueChange={(v) => setCustomerId(v ?? "")}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t.selectCustomer} />
            </SelectTrigger>
            <SelectContent>
              {customers.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{t.salesman}</Label>
          <Select
            items={salesmanItems}
            value={salesmanId || NONE}
            onValueChange={(v) => setSalesmanId(!v || v === NONE ? "" : v)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t.noSalesman} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t.noSalesman}</SelectItem>
              {salesmen.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{t.reference}</Label>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder={t.optional} />
        </div>
        <div className="space-y-1.5">
          <Label>{dict.sales.ppnLabel}</Label>
          <Select
            items={{ yes: dict.sales.ppnOn, no: dict.sales.ppnOff }}
            value={isPpn ? "yes" : "no"}
            onValueChange={(v) => setIsPpn(v === "yes")}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="no">{dict.sales.ppnOff}</SelectItem>
              <SelectItem value="yes">{dict.sales.ppnOn}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        {lines.map((l, i) => {
          const p = productById[l.productId];
          const over = p ? Number(l.quantity) > p.available : false;
          return (
            <div key={i} className="grid grid-cols-[1fr_5rem_8rem_auto] items-start gap-2">
              <div>
                <Select items={productItems} value={l.productId} onValueChange={(v) => onPickProduct(i, v ?? "")}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t.selectProduct} />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((pr) => (
                      <SelectItem key={pr.id} value={pr.id}>
                        {pr.sku} — {pr.name} ({pr.available} {t.available})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {over && p && (
                  <p className="mt-1 text-xs text-destructive">
                    {t.onlyAvailable.replace("{qty}", String(p.available))}
                  </p>
                )}
              </div>
              <Input
                type="number"
                min="0"
                className="text-right"
                value={l.quantity}
                onChange={(e) => setLine(i, { quantity: e.target.valueAsNumber || 0 })}
              />
              <CurrencyInput value={l.unitPrice} onValueChange={(v) => setLine(i, { unitPrice: v ?? 0 })} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={lines.length <= 1}
                onClick={() => setLines((ls) => ls.filter((_, idx) => idx !== i))}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setLines((ls) => [...ls, { productId: "", quantity: 1, unitPrice: 0 }])}
        >
          <Plus className="mr-1 size-4" />
          {t.addLine}
        </Button>
      </div>

      <div className="flex items-center justify-between border-t pt-4">
        <span className="text-sm font-medium">
          {isPpn
            ? `${t.total}: ${formatIDR(grandTotal)} (${dict.sales.subtotal} ${formatIDR(total)} + ${dict.sales.ppnLine} ${formatIDR(ppn)})`
            : `${t.total}: ${formatIDR(total)}`}
        </span>
        <Button type="button" disabled={!canSubmit} onClick={onSubmit}>
          {busy ? dict.common.saving : t.submitOrder}
        </Button>
      </div>
    </div>
  );
}
