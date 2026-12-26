import { MessageCircle } from "lucide-react";
import { AgingTable } from "@/components/contacts/aging-table";
import { LinkButton } from "@/components/ui/link-button";
import { SearchBox } from "@/components/ui/search-box";
import { getDict } from "@/lib/i18n/server";
import { listCustomerAging } from "@/server/services/balances.service";

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const [dict, customers, { q = "" }] = await Promise.all([
    getDict(),
    listCustomerAging(),
    searchParams,
  ]);
  const t = dict.contacts;
  const rows = customers.map((c) => ({
    ...c,
    note: [c.city, c.province].filter(Boolean).join(", "),
    href: `/customers/${c.id}`,
    action: (
      <LinkButton
        href={`/communication?customer=${c.id}`}
        variant="ghost"
        size="sm"
        title={dict.communication.chat}
      >
        <MessageCircle className="size-4" />
        <span className="max-lg:sr-only">{dict.communication.chat}</span>
      </LinkButton>
    ),
  }));
  const wanted = q.trim().toLowerCase();

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{dict.nav.customers}</h1>
          <p className="text-sm text-muted-foreground">{t.agingHelp}</p>
        </div>
        <LinkButton href="/customers/new">{t.newCustomer}</LinkButton>
      </div>
      <SearchBox placeholder={t.searchHint} />
      <AgingTable
        rows={rows.filter((r) => `${r.name} ${r.note}`.toLowerCase().includes(wanted))}
        empty={wanted ? dict.list.nothing : t.noCustomers}
      />
    </div>
  );
}
