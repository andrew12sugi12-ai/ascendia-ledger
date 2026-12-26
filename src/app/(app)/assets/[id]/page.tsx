import { notFound } from "next/navigation";
import { ConfirmButton } from "@/components/admin/confirm-button";
import { ConfirmDeleteButton } from "@/components/admin/confirm-delete-button";
import { AssetActions, RecordDepreciationButton } from "@/components/assets/asset-actions";
import { BackLink } from "@/components/back-link";
import { Details } from "@/components/details";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatIDR } from "@/lib/currency";
import { monthName } from "@/lib/i18n/dates";
import { fill } from "@/lib/i18n/fill";
import { getDict, getLocale } from "@/lib/i18n/server";
import { businessToday } from "@/lib/report-dates";
import { cn } from "@/lib/utils";
import { undoAssetStepAction } from "@/server/actions/fixed-assets.actions";
import {
  accountOption,
  isCashBank,
  isOtherDebt,
  listActiveAccounts,
} from "@/server/services/accounts.service";
import { assetFigures, getFixedAsset, lastAssetStep } from "@/server/services/fixed-assets.service";

const day = (date: Date) => date.toLocaleDateString("id-ID");

export default async function AssetDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [dict, locale, asset, accounts] = await Promise.all([
    getDict(),
    getLocale(),
    getFixedAsset(id),
    listActiveAccounts(),
  ]);
  if (!asset) notFound();

  const t = dict.assets;
  const today = businessToday();
  const { cost, accumulated, bookValue } = assetFigures(asset);
  const disposed = asset.status === "DISPOSED";
  const month = (date: Date) => monthName(date, locale, "short");
  const account = (a: { code: string; name: string }) => `${a.code} — ${a.name}`;

  const last = lastAssetStep(asset);
  const lastText =
    last &&
    (last.type === "DEPRECIATION"
      ? `${fill(dict.assetSteps.DEPRECIATION, { month: month(last.month.periodDate) })}: ${formatIDR(last.month.amount)}`
      : `${dict.assetSteps[last.type]}, ${day(last.event.date)}`);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <BackLink href="/assets">{t.backToAssets}</BackLink>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {asset.name}
            <Badge variant={asset.status === "ACTIVE" ? "secondary" : "outline"}>
              {dict.assetStatuses[asset.status]}
            </Badge>
          </h1>
          <p className="text-sm text-muted-foreground">
            {[asset.category, asset.reference].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!disposed && (
            <AssetActions
              assetId={asset.id}
              bookValue={bookValue}
              cashBankAccounts={accounts.filter(isCashBank).map(accountOption)}
              fundingAccounts={accounts
                .filter((a) => isCashBank(a) || isOtherDebt(a))
                .map(accountOption)}
            />
          )}
          {lastText ? (
            <ConfirmButton
              label={dict.undo.button}
              title={dict.undo.title}
              description={lastText}
              body={dict.undo.body}
              done={dict.undo.done}
              action={undoAssetStepAction.bind(null, asset.id)}
            />
          ) : (
            <ConfirmDeleteButton
              description={asset.name}
              body={t.deleteBody}
              redirectTo="/assets"
              action={undoAssetStepAction.bind(null, asset.id)}
            />
          )}
        </div>
      </div>

      <Details
        rows={[
          [t.bookValue, disposed ? "—" : formatIDR(bookValue)],
          [t.cost, formatIDR(cost)],
          [t.accumulatedDepreciation, formatIDR(accumulated)],
          [t.salvageValue, formatIDR(asset.salvageValue)],
          [t.acquisitionDate, day(asset.acquisitionDate)],
          [t.usefulLifeMonths, asset.usefulLifeMonths],
          [t.method, dict.depreciationMethods[asset.method]],
          [t.assetAccount, account(asset.assetAccount)],
          [t.accumulatedAccount, account(asset.accumulatedAccount)],
          [t.expenseAccount, account(asset.expenseAccount)],
          [t.notes, asset.notes],
        ]}
      />

      <section className="space-y-3">
        <h2 className="text-lg font-medium">{t.scheduleTitle}</h2>
        <Table cards>
          <TableHeader>
            <TableRow>
              <TableHead>{t.colPeriod}</TableHead>
              <TableHead className="text-right">{t.colAmount}</TableHead>
              <TableHead className="hidden text-right sm:table-cell">{t.colBookValue}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {asset.entries.map((e) => {
              const posted = e.status === "POSTED";
              const amount = Number(e.amount);
              const due = !posted && amount > 0 && e.periodDate <= today;
              return (
                <TableRow key={e.id}>
                  <TableCell>
                    <span className="mr-2 text-muted-foreground tabular-nums">{e.sequence}.</span>
                    {month(e.periodDate)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatIDR(amount)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {formatIDR(e.bookValueAfter)}
                  </TableCell>
                  <TableCell className="max-sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {posted ? (
                        <Badge variant="outline">{t.entryPosted}</Badge>
                      ) : (
                        <>
                          {due && <Badge variant="destructive">{t.entryDue}</Badge>}
                          {amount > 0 && (
                            <RecordDepreciationButton
                              entryId={e.id}
                              month={month(e.periodDate)}
                              date={e.periodDate}
                              amount={amount}
                            />
                          )}
                        </>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
            {asset.entries.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  {t.nothingToDepreciate}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
          {asset.entries.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell>{dict.common.total}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatIDR(asset.entries.reduce((sum, e) => sum + Number(e.amount), 0))}
                </TableCell>
                <TableCell className="hidden sm:table-cell" />
                <TableCell className="max-sm:hidden" />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </section>

      {asset.events.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-medium">{t.eventsTitle}</h2>
          <Table>
            <TableBody>
              {asset.events.map((e) => {
                const result = Number(e.resultAmount ?? 0);
                return (
                  <TableRow key={e.id}>
                    <TableCell>{day(e.date)}</TableCell>
                    <TableCell className="whitespace-normal">
                      {dict.assetSteps[e.type]}
                      {e.note && (
                        <span className="block text-xs text-muted-foreground">{e.note}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatIDR(e.amount)}
                      {result !== 0 && (
                        <span
                          className={cn(
                            "block text-xs",
                            result > 0 ? "text-success" : "text-destructive"
                          )}
                        >
                          {result > 0 ? "+" : "−"}
                          {formatIDR(Math.abs(result))}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </section>
      )}
    </div>
  );
}
