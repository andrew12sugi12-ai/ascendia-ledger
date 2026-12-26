import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { CommunicationHub } from "@/components/communication/communication-hub";
import { WhatsAppTest } from "@/components/communication/whatsapp-test";
import { getDict } from "@/lib/i18n/server";
import { isWhatsAppConfigured, templateNameForKind, whatsAppProvider } from "@/lib/whatsapp";
import { listCustomerArSummary } from "@/server/services/balances.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

const SENDER = {
  meta: "WHATSAPP_PHONE_NUMBER_ID",
  twilio: "TWILIO_WHATSAPP_FROM",
  gupshup: "GUPSHUP_SOURCE",
} as const;

export default async function CommunicationPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  const [session, dict, { customer }] = await Promise.all([auth(), getDict(), searchParams]);
  const user = session?.user;
  if (!user) redirect("/login");
  if (user.role === "WAREHOUSE") redirect("/warehouse");

  const t = dict.communication;
  const isSalesman = user.role === "SALESMAN";
  // Salesmen see their own toko only, the same as on My Toko.
  const salesman = isSalesman ? await getSalesmanForUser(user.id) : null;
  const customers = isSalesman
    ? salesman
      ? await listCustomerArSummary({ salesmanId: salesman.id })
      : []
    : await listCustomerArSummary();
  const apiConfigured = isWhatsAppConfigured();
  const provider = whatsAppProvider();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">
          {isSalesman ? t.subtitleSalesman : t.subtitle}
        </p>
      </div>
      <CommunicationHub
        customers={customers}
        initialCustomerId={customer}
        apiConfigured={apiConfigured}
        fixedText={(["invoice", "suratJalan"] as const).filter((k) => templateNameForKind(k))}
        canSend={!isSalesman}
      />
      {user.role === "ADMIN" && (
        <WhatsAppTest
          apiConfigured={apiConfigured}
          provider={provider}
          configuredSender={process.env[SENDER[provider]] ?? null}
        />
      )}
    </div>
  );
}
