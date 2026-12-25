import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDict } from "@/lib/i18n/server";
import { listCustomerArSummary } from "@/server/services/balances.service";
import { isWhatsAppConfigured, whatsAppProvider } from "@/lib/whatsapp";
import { CommunicationHub } from "@/components/communication/communication-hub";
import { WhatsAppTest } from "@/components/communication/whatsapp-test";

export default async function CommunicationPage({
  searchParams,
}: {
  searchParams: Promise<{ customer?: string }>;
}) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user) redirect("/login");
  if (role !== "ADMIN" && role !== "BOOKKEEPER" && role !== "SALESMAN") redirect("/dashboard");

  const dict = await getDict();
  const t = dict.communication;
  const { customer: initialCustomerId } = await searchParams;
  const rows = await listCustomerArSummary();
  const customers = rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    receivable: r.receivable,
    pastDue: r.pastDue,
    dueSoon: r.dueSoon,
    daysOverdue: r.daysOverdue,
    oldestDue: r.oldestDueDate ? r.oldestDueDate.toLocaleDateString("id-ID") : null,
    nearestDue: r.nearestDueDate ? r.nearestDueDate.toLocaleDateString("id-ID") : null,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.title}</h1>
        <p className="text-sm text-muted-foreground">{t.subtitle}</p>
      </div>
      {role === "ADMIN" && (
        <WhatsAppTest
          apiConfigured={isWhatsAppConfigured()}
          provider={whatsAppProvider()}
          configuredSender={
            whatsAppProvider() === "twilio"
              ? process.env.TWILIO_WHATSAPP_FROM ?? null
              : whatsAppProvider() === "gupshup"
                ? process.env.GUPSHUP_SOURCE ?? null
                : process.env.WHATSAPP_PHONE_NUMBER_ID ?? null
          }
        />
      )}
      <CommunicationHub
        customers={customers}
        company={dict.reports.companyName}
        apiConfigured={isWhatsAppConfigured()}
        initialCustomerId={initialCustomerId ?? null}
        canSend={role !== "SALESMAN"}
      />
    </div>
  );
}
