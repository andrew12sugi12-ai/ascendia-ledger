"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useI18n } from "@/components/i18n-provider";
import { AddressDate, useAddressFilter } from "@/components/ui/address-filter";
import { Button } from "@/components/ui/button";
import { OptionSelect, type Option } from "@/components/ui/option-select";
import { SearchBox } from "@/components/ui/search-box";

const ALL = "all";
const FILTERS = ["q", "status", "from", "to"];

/** The search box, status and period above a list (see `readListFilter`). */
export function ListFilters({
  placeholder,
  statuses,
}: {
  /** What can be searched for. */
  placeholder: string;
  /** The choices besides "everything". */
  statuses?: Option[];
}) {
  const { dict } = useI18n();
  const t = dict.list;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const status = useAddressFilter("status");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SearchBox placeholder={placeholder} />
      {statuses && (
        <OptionSelect
          aria-label={dict.common.status}
          className="sm:w-52"
          options={[{ id: ALL, label: t.all }, ...statuses]}
          value={status.value || ALL}
          onValueChange={(id) => status.change(id === ALL ? "" : id, 0)}
        />
      )}
      <div className="flex w-full items-center gap-2 sm:w-auto">
        <AddressDate name="from" aria-label={t.from} title={t.from} className="sm:w-36" />
        <span className="text-sm text-muted-foreground">–</span>
        <AddressDate name="to" aria-label={t.to} title={t.to} className="sm:w-36" />
      </div>
      {FILTERS.some((key) => params.get(key)) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.replace(pathname, { scroll: false })}
        >
          {t.clear}
        </Button>
      )}
    </div>
  );
}
