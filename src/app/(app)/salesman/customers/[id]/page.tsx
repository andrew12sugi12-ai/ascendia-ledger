import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { getSalesmanForUser } from "@/server/services/salesmen.service";
import { getCustomerLedger } from "@/server/services/balances.service";
import { KartuLedger } from "@/components/contacts/kartu-ledger";
import { LinkButton } from "@/components/ui/link-button";

export default async function SalesmanCustomerCardPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  const user = session?.user;
  if (!user) redirect("/login");

  const { id } = await params;
  const salesman = await getSalesmanForUser(user.id);
  if (!salesman) redirect("/salesman/customers");

  const { customer, entries, balance } = await getCustomerLedger(id);
  if (!customer) notFound();
  // A salesman may only open the kartu for toko assigned to them.
  if (customer.salesmanId !== salesman.id) redirect("/salesman/customers");

  const dict = await getDict();

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{customer.name}</h1>
          <p className="text-sm text-muted-foreground">
            {[customer.contactName, customer.phone].filter(Boolean).join(" · ") ||
              dict.common.noContactInfo}
          </p>
        </div>
        <LinkButton href="/salesman/customers" variant="outline">
          {dict.common.back}
        </LinkButton>
      </div>

      <KartuLedger
        title={dict.contacts.kartuPiutang}
        subtitle={customer.name}
        entries={entries}
        balance={balance}
      />
    </div>
  );
}
