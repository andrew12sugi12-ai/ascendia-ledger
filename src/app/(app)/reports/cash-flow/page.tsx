import { getCashFlow, getCashFlowIndirect } from "@/server/services/reports.service";
import { getDict } from "@/lib/i18n/server";
import { formatIDR } from "@/lib/currency";
import { DateFilter } from "@/components/reports/date-filter";
import { PrintButton } from "@/components/reports/print-button";
import { ExcelButton } from "@/components/reports/excel-button";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { reportDate, reportRange } from "@/lib/report-dates";

function Row({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap pl-4 text-sm">
      <span>{label}</span>
      <span className={amount < 0 ? "text-destructive" : ""}>{formatIDR(amount)}</span>
    </div>
  );
}

export default async function CashFlowPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; end?: string }>;
}) {
  const dict = await getDict();
  const params = await searchParams;
  const { start, end, startDate, endDate } = reportRange(params.start, params.end);

  const [flow, indirect] = await Promise.all([
    getCashFlow(startDate, endDate),
    getCashFlowIndirect(startDate, endDate),
  ]);
  const t = dict.reports;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <h1 className="text-2xl font-semibold tracking-tight">{t.cashFlowTitle}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <DateFilter paramName="start" label={t.from} defaultValue={start} />
          <DateFilter paramName="end" label={t.to} defaultValue={end} />
          <ExcelButton href={`/api/reports/export?type=cashflow&start=${start}&end=${end}`} />
          <PrintButton />
        </div>
      </div>

      <div className="mx-auto max-w-xl space-y-4 rounded-xl border bg-card p-6">
        <div className="border-b pb-3 text-center">
          <p className="text-base font-semibold">{t.companyName}</p>
          <p className="text-sm font-medium">{t.cashFlowTitle}</p>
          <p className="text-xs text-muted-foreground">
            {reportDate(start)} – {reportDate(end)}
          </p>
        </div>
        <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap text-sm font-medium">
          <span>{t.openingBalance}</span>
          <span>{formatIDR(flow.openingBalance)}</span>
        </div>

        <Separator />

        <section className="space-y-1.5">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t.operatingActivities}
          </h2>
          <Row label={t.salesReceipts} amount={flow.salesReceipts} />
          <Row label={t.customerReceipts} amount={flow.customerReceipts} />
          <Row label={t.purchasePayments} amount={flow.purchasePayments} />
          <Row label={t.supplierPayments} amount={flow.supplierPayments} />
          <Row label={t.expensePayments} amount={flow.expensePayments} />
          {flow.otherMovements !== 0 && (
            <Row label={t.otherMovements} amount={flow.otherMovements} />
          )}
          <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap border-t pt-2 text-sm font-semibold">
            <span>{t.netOperating}</span>
            <span className={flow.netOperating < 0 ? "text-destructive" : ""}>
              {formatIDR(flow.netOperating)}
            </span>
          </div>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t.investingActivities}
          </h2>
          <Row label={t.assetPurchases} amount={flow.assetPurchases} />
          <Row label={t.assetSales} amount={flow.assetSales} />
          <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap border-t pt-2 text-sm font-semibold">
            <span>{t.netInvesting}</span>
            <span className={flow.netInvesting < 0 ? "text-destructive" : ""}>
              {formatIDR(flow.netInvesting)}
            </span>
          </div>
        </section>

        <section className="space-y-1.5">
          <h2 className="text-sm font-medium text-muted-foreground">
            {t.financingActivities}
          </h2>
          <Row label={t.loanProceeds} amount={flow.loanProceeds} />
          <Row label={t.loanRepayments} amount={flow.loanRepayments} />
          {flow.ownerCapital !== 0 && <Row label={t.ownerCapital} amount={flow.ownerCapital} />}
          <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap border-t pt-2 text-sm font-semibold">
            <span>{t.netFinancing}</span>
            <span className={flow.netFinancing < 0 ? "text-destructive" : ""}>
              {formatIDR(flow.netFinancing)}
            </span>
          </div>
        </section>

        <Separator />

        <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap text-sm font-semibold">
          <span>{t.netChange}</span>
          <span className={flow.netChange < 0 ? "text-destructive" : ""}>
            {formatIDR(flow.netChange)}
          </span>
        </div>

        <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap text-lg font-bold">
          <span>{t.closingBalance}</span>
          <span>{formatIDR(flow.closingBalance)}</span>
        </div>
      </div>

      {/* Indirect-method reconciliation of operating cash */}
      <div className="mx-auto max-w-xl space-y-3 rounded-xl border bg-card p-6">
        <div className="border-b pb-3 text-center">
          <p className="text-sm font-medium">{t.cashFlowIndirectTitle}</p>
        </div>
        <Row label={t.netProfit} amount={indirect.netIncome} />
        <Row label={t.depreciationAmortization} amount={indirect.depreciationAmortization} />
        <div className="pt-1 text-sm font-medium text-muted-foreground">{t.workingCapitalChanges}</div>
        {indirect.workingCapital.map((w) => (
          <Row key={w.code} label={w.name} amount={w.effect} />
        ))}
        <div className="flex justify-between gap-4 [&>:last-child]:whitespace-nowrap border-t pt-2 text-sm font-semibold">
          <span>{t.netOperating}</span>
          <span className={indirect.netOperatingIndirect < 0 ? "text-destructive" : ""}>
            {formatIDR(indirect.netOperatingIndirect)}
          </span>
        </div>
        {Math.abs(indirect.difference) >= 0.01 && (
          <Row label={t.reconcilingDifference} amount={indirect.difference} />
        )}
      </div>

      <section className="max-w-xl space-y-3">
        <h2 className="text-lg font-medium">{t.cashDetail}</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{dict.common.code}</TableHead>
              <TableHead>{dict.common.account}</TableHead>
              <TableHead className="text-right">{dict.dashboard.balance}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {flow.closingByAccount.map((r) => (
              <TableRow key={r.code}>
                <TableCell className="font-mono">{r.code}</TableCell>
                <TableCell>{r.name}</TableCell>
                <TableCell className="text-right">{formatIDR(r.balance)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={2}>{dict.common.total}</TableCell>
              <TableCell className="text-right">{formatIDR(flow.closingBalance)}</TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </section>
    </div>
  );
}
