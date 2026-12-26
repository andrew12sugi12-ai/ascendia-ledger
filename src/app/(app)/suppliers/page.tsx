import { AgingTable } from "@/components/contacts/aging-table";
import { LinkButton } from "@/components/ui/link-button";
import { SearchBox } from "@/components/ui/search-box";
import { getDict } from "@/lib/i18n/server";
import { listSupplierAging } from "@/server/services/balances.service";

export default async function SuppliersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, suppliers, { q = "" }] = await Promise.all([
    getDict(),
    listSupplierAging(),
    searchParams,
  ]);
  const t = dict.contacts;
  const wanted = q.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.nav.suppliers}</h1>
          <p className="text-sm text-muted-foreground">{t.apAgingHelp}</p>
        </div>
        <LinkButton href="/suppliers/new">{t.newSupplier}</LinkButton>
      </div>
      <SearchBox placeholder={t.searchName} />
      <AgingTable
        rows={suppliers
          .filter((s) => s.name.toLowerCase().includes(wanted))
          .map((s) => ({ ...s, href: `/suppliers/${s.id}` }))}
        empty={wanted ? dict.list.nothing : t.noSuppliers}
      />
    </div>
  );
}
