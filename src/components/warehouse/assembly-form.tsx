"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-input";
import { Field, Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { SearchSelect } from "@/components/ui/search-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import { fill } from "@/lib/i18n/fill";
import { businessToday } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { assemblyOrderSchema, type AssemblyOrderInput } from "@/lib/validation/assembly";
import { createAssemblyAction } from "@/server/actions/assembly.actions";

const LIST = "/warehouse/assembly";
const qty = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 3 });

export type AssemblyBike = {
  id: string;
  sku: string;
  name: string;
  commissionRate: number;
  materialPerBike: number;
  maxBuildable: number;
  parts: {
    componentId: string;
    sku: string;
    name: string;
    perBike: number;
    onHand: number;
    lineCost: number;
  }[];
};

export function AssemblyForm({ bikes }: { bikes: AssemblyBike[] }) {
  const { dict } = useI18n();
  const t = dict.assembly;
  const { run, go, busy } = useAction();
  const form = useForm<AssemblyOrderInput>({
    resolver: zodResolver(assemblyOrderSchema),
    defaultValues: {
      bikeId: bikes[0]?.id ?? "",
      date: businessToday(),
      quantity: 1,
      reworkCount: 0,
      note: "",
    },
  });
  const { control } = form;
  const [bikeId, quantity] = useWatch({ control, name: ["bikeId", "quantity"] });
  const bike = bikes.find((b) => b.id === bikeId);
  const units = quantity || 0;

  const onSubmit = (values: AssemblyOrderInput) =>
    run(
      () => createAssemblyAction(values),
      ({ number }) => {
        toast.success(fill(t.built, { number }));
        go(LIST);
      }
    );

  if (bikes.length === 0) {
    return <p className="text-sm text-muted-foreground">{t.noBikes}</p>;
  }

  return (
    <Form {...form}>
      <form noValidate onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-5">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <Field control={control} name="bikeId" label={t.bike}>
            {(field) => (
              <SearchSelect
                ref={field.ref}
                options={bikes.map((b) => ({ id: b.id, label: `${b.sku} — ${b.name}` }))}
                placeholder={t.pickBike}
                value={field.value}
                onValueChange={field.onChange}
              />
            )}
          </Field>
          <Field control={control} name="date" label={dict.common.date}>
            {(field) => (
              <DateInput ref={field.ref} value={field.value} onValueChange={field.onChange} />
            )}
          </Field>
        </div>

        {bike && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                control={control}
                name="quantity"
                label={t.quantity}
                help={fill(t.maxBuildable, { n: bike.maxBuildable })}
              >
                {(field) => (
                  <NumberInput
                    ref={field.ref}
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              </Field>
              <Field control={control} name="reworkCount" label={t.reworkCount} help={t.reworkHelp}>
                {(field) => (
                  <NumberInput
                    ref={field.ref}
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              </Field>
            </div>

            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.component}</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">{t.perBike}</TableHead>
                  <TableHead className="text-right">{t.onHand}</TableHead>
                  <TableHead className="text-right">{t.needed}</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">{t.lineCost}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bike.parts.map((p) => {
                  const needed = p.perBike * units;
                  return (
                    <TableRow key={p.componentId}>
                      <TableCell className="whitespace-normal">
                        {p.name}
                        <span className="block font-mono text-xs text-muted-foreground">{p.sku}</span>
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {qty(p.perBike)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{qty(p.onHand)}</TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          needed > p.onHand && "font-medium text-destructive"
                        )}
                      >
                        {qty(needed)}
                      </TableCell>
                      <TableCell className="hidden text-right tabular-nums sm:table-cell">
                        {formatIDR(p.lineCost)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>

            <Field
              control={control}
              name="note"
              label={
                <>
                  {t.note}{" "}
                  <span className="font-normal text-muted-foreground">({dict.common.optional})</span>
                </>
              }
            >
              {(field) => <Input {...field} value={field.value ?? ""} />}
            </Field>

            <dl className="space-y-1 rounded-md bg-muted/40 p-4 text-sm [&>div]:flex [&>div]:justify-between [&>div]:gap-4 [&_dd]:tabular-nums">
              <div>
                <dt className="text-muted-foreground">{t.materialCost}</dt>
                <dd>{formatIDR(bike.materialPerBike * units)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {t.laborCost}, {fill(t.perUnit, { rate: formatIDR(bike.commissionRate) })}
                </dt>
                <dd>{formatIDR(bike.commissionRate * units)}</dd>
              </div>
              <div className="border-t pt-1 font-medium">
                <dt>{t.totalValue}</dt>
                <dd>{formatIDR((bike.materialPerBike + bike.commissionRate) * units)}</dd>
              </div>
              <div className="text-muted-foreground">
                <dt>{t.perUnitCost}</dt>
                <dd>{formatIDR(bike.materialPerBike + bike.commissionRate)}</dd>
              </div>
            </dl>
          </>
        )}

        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? dict.common.saving : t.build}
          </Button>
          <Button type="button" variant="outline" onClick={() => go(LIST)}>
            {dict.common.cancel}
          </Button>
        </div>
      </form>
    </Form>
  );
}
