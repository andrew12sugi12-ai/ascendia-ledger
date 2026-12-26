"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Check,
  Copy,
  FileText,
  MessageCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/components/ui/search-select";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import { formatIDR } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import { waLink } from "@/lib/phone";
import { cn } from "@/lib/utils";
import {
  getConversationAction,
  getCustomerDocumentsAction,
  sendWhatsAppMessageAction,
} from "@/server/actions/communication.actions";
import type { CustomerArSummary } from "@/server/services/balances.service";
import type { ConversationMessage, CustomerDoc } from "@/server/services/communication.service";

type Kind = "reminder" | "invoice" | "suratJalan" | "free";

const day = (date: Date) => date.toLocaleDateString("id-ID");

/** The usual text for a message. "" when there is nothing to say yet. */
function compose(
  dict: Dict,
  customer: CustomerArSummary,
  kind: Kind,
  doc: CustomerDoc | undefined
) {
  const t = dict.communication;
  const { name } = customer;
  const company = dict.reports.companyName;
  if (kind === "reminder") {
    if (customer.receivable <= 0) return "";
    const payNow = customer.pastDue + customer.dueSoon;
    const due = customer.nearestDueDate;
    const template = payNow <= 0 ? t.reminderNoDue : due ? t.reminderTemplate : t.reminderNoDate;
    return fill(template, {
      name,
      payNow: formatIDR(payNow),
      total: formatIDR(customer.receivable),
      nearestDue: due ? day(due) : "",
    });
  }
  if (kind === "invoice" && doc?.dueDate) {
    return fill(t.invoiceTemplate, {
      name,
      company,
      inv: doc.invoiceNo,
      amount: formatIDR(doc.amount),
      due: day(doc.dueDate),
    });
  }
  if (kind === "suratJalan" && doc?.delivery) {
    return fill(t.suratJalanTemplate, {
      name,
      company,
      sj: doc.delivery.number,
      date: day(doc.delivery.date),
    });
  }
  return "";
}

export function CommunicationHub({
  customers,
  initialCustomerId,
  ...chat
}: {
  customers: CustomerArSummary[];
  initialCustomerId?: string;
  /** The app can send by itself. Otherwise it opens WhatsApp with the text ready. */
  apiConfigured: boolean;
  /** Messages for which WhatsApp only takes its approved text. */
  fixedText: Kind[];
  canSend: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.communication;
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(initialCustomerId);

  const selected = customers.find((c) => c.id === selectedId);
  const wanted = query.trim().toLowerCase();
  const shown = customers
    .filter((c) => c.name.toLowerCase().includes(wanted))
    .sort((a, b) => b.pastDue - a.pastDue || a.name.localeCompare(b.name));

  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[minmax(200px,260px)_minmax(0,1fr)]">
      {/* On a phone the list makes room for the customer that is open. */}
      <div className={cn("md:border-r", selected && "hidden md:block")}>
        <div className="relative border-b p-2.5">
          <Search className="absolute top-4.5 left-5 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label={t.searchPlaceholder}
            placeholder={t.searchPlaceholder}
            className="pl-8"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="max-h-[520px] overflow-y-auto">
          {shown.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === selectedId}
              onClick={() => setSelectedId(c.id)}
              className={cn(
                "block w-full border-l-2 px-3 py-2 text-left transition-colors",
                c.id === selectedId
                  ? "border-l-primary bg-muted"
                  : "border-l-transparent hover:bg-muted/50"
              )}
            >
              <span className="block text-sm font-medium">{c.name}</span>
              <span
                className={cn(
                  "block text-xs text-muted-foreground tabular-nums",
                  c.pastDue > 0 && "text-destructive"
                )}
              >
                {c.pastDue > 0
                  ? `${t.due} ${formatIDR(c.pastDue)}`
                  : c.receivable > 0
                    ? `${t.outstanding} ${formatIDR(c.receivable)}`
                    : t.paid}
              </span>
            </button>
          ))}
          {shown.length === 0 && (
            <p className="p-4 text-center text-sm text-muted-foreground">{t.noCustomers}</p>
          )}
        </div>
      </div>

      {selected ? (
        <Chat
          key={selected.id}
          customer={selected}
          onBack={() => setSelectedId(undefined)}
          {...chat}
        />
      ) : (
        <p className="hidden min-h-[360px] items-center justify-center p-4 text-center text-sm text-muted-foreground md:flex">
          {t.selectPrompt}
        </p>
      )}
    </div>
  );
}

function Chat({
  customer,
  apiConfigured,
  fixedText,
  canSend,
  onBack,
}: {
  customer: CustomerArSummary;
  apiConfigured: boolean;
  fixedText: Kind[];
  canSend: boolean;
  onBack: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.communication;
  const [messages, setMessages] = useState<ConversationMessage[] | null>(null);

  const load = useCallback(
    () =>
      getConversationAction(customer.id).then((res) => {
        if (res.ok) setMessages(res.data);
      }),
    [customer.id]
  );

  // Replies and "delivered" come in by themselves while this customer is open.
  useEffect(() => {
    void load();
    if (!apiConfigured) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => clearInterval(timer);
  }, [load, apiConfigured]);

  return (
    <div className="min-h-[360px] min-w-0 space-y-4 p-4">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:hidden"
      >
        <ArrowLeft className="size-4" />
        {dict.common.back}
      </button>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-medium">{customer.name}</h2>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            {customer.phone && <MessageCircle className="size-3.5" />}
            {customer.phone ?? t.noPhone}
          </p>
        </div>
        {customer.pastDue > 0 && (
          <div className="text-right text-xs text-muted-foreground">
            <p>{t.due}</p>
            <p className="text-sm font-medium text-destructive tabular-nums">
              {formatIDR(customer.pastDue)}
            </p>
            <p>
              {customer.oldestDueDate
                ? fill(dict.list.daysLate, { n: customer.daysOverdue })
                : dict.common.openingBalance}
            </p>
          </div>
        )}
      </div>

      <section className="rounded-lg border">
        <div className="flex items-center justify-between border-b px-3 py-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">{t.conversation}</h3>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t.refresh}
            title={t.refresh}
            onClick={() => load()}
          >
            <RefreshCw />
          </Button>
        </div>
        <div className="flex max-h-56 flex-col gap-2 overflow-y-auto p-3">
          {messages?.map((m) => {
            const sent = m.direction === "OUTBOUND";
            return (
              <div
                key={m.id}
                className={cn(
                  "max-w-[80%] rounded-lg px-3 py-1.5 text-sm",
                  sent ? "self-end bg-primary/10" : "self-start bg-muted"
                )}
              >
                <p className="wrap-anywhere whitespace-pre-wrap">{m.body}</p>
                <p className="mt-0.5 text-right text-xs text-muted-foreground">
                  {m.createdAt.toLocaleString("id-ID", {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {sent && m.status === "FAILED" && (
                    <span className="text-destructive"> · {t.failed}</span>
                  )}
                </p>
              </div>
            );
          })}
          {messages?.length === 0 && (
            <p className="py-4 text-center text-xs text-muted-foreground">{t.noMessages}</p>
          )}
          {!messages && (
            <p className="py-4 text-center text-xs text-muted-foreground">{dict.common.loading}</p>
          )}
        </div>
      </section>

      {canSend && (
        <Composer
          customer={customer}
          apiConfigured={apiConfigured}
          fixedText={fixedText}
          onSent={load}
        />
      )}
    </div>
  );
}

function Composer({
  customer,
  apiConfigured,
  fixedText,
  onSent,
}: {
  customer: CustomerArSummary;
  apiConfigured: boolean;
  fixedText: Kind[];
  onSent: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.communication;
  const { run, busy } = useAction();
  const [docs, setDocs] = useState<CustomerDoc[] | null>(null);
  const [kind, setKind] = useState<Kind>("reminder");
  const [docId, setDocId] = useState("");
  const [text, setText] = useState(() => compose(dict, customer, "reminder", undefined));
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let current = true;
    getCustomerDocumentsAction(customer.id).then((res) => {
      if (current) setDocs(res.ok ? res.data : []);
    });
    return () => {
      current = false;
    };
  }, [customer.id]);

  const kinds = [
    { id: "reminder", label: t.tabReminder, icon: Bell },
    { id: "invoice", label: t.tabInvoice, icon: FileText },
    { id: "suratJalan", label: t.tabSuratJalan, icon: Truck },
    { id: "free", label: t.tabFree, icon: MessageSquare },
  ] as const;
  const aboutDocument = kind === "invoice" || kind === "suratJalan";
  const choices = docs?.filter((d) => (kind === "suratJalan" ? d.delivery : d.isCredit));
  const ready = text.trim() !== "" && (!aboutDocument || docId !== "");
  const link = waLink(customer.phone, text);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(dict.common.somethingWentWrong);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {kinds.map(({ id, label, icon: Icon }) => (
          <Button
            key={id}
            type="button"
            variant={kind === id ? "default" : "outline"}
            aria-pressed={kind === id}
            onClick={() => {
              setKind(id);
              setDocId("");
              setText(compose(dict, customer, id, undefined));
            }}
          >
            <Icon />
            {label}
          </Button>
        ))}
      </div>

      {aboutDocument &&
        (!choices ? (
          <p className="text-sm text-muted-foreground">{dict.common.loading}</p>
        ) : choices.length === 0 ? (
          <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
            {t.noDocuments}
          </p>
        ) : (
          <SearchSelect
            key={kind}
            aria-label={t.pickDocument}
            placeholder={t.pickDocument}
            options={choices.map((d) => ({
              id: d.saleId,
              label:
                kind === "suratJalan" && d.delivery
                  ? `${d.delivery.number} · ${day(d.delivery.date)}`
                  : `${d.invoiceNo} · ${day(d.date)}`,
              hint: kind === "suratJalan" ? d.invoiceNo : formatIDR(d.amount),
            }))}
            value={docId}
            onValueChange={(id) => {
              setDocId(id);
              setText(
                compose(
                  dict,
                  customer,
                  kind,
                  choices.find((d) => d.saleId === id)
                )
              );
            }}
          />
        ))}

      <div className="space-y-1.5">
        <Textarea
          rows={5}
          aria-label={t.messagePlaceholder}
          placeholder={
            aboutDocument ? t.pickFirst : kind === "reminder" ? t.nothingOwed : t.messagePlaceholder
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {apiConfigured && fixedText.includes(kind) && (
          <p className="text-xs text-muted-foreground">{t.fixedText}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {apiConfigured && (
          <Button
            type="button"
            disabled={!ready || busy || !link}
            onClick={() =>
              run(
                () =>
                  sendWhatsAppMessageAction({
                    customerId: customer.id,
                    message: text,
                    kind,
                    docId: docId || undefined,
                  }),
                () => {
                  toast.success(t.sent);
                  onSent();
                },
                // A message that failed is in the conversation too.
                onSent
              )
            }
          >
            <Send />
            {t.sendDirect}
          </Button>
        )}
        {link && ready ? (
          <Button
            variant={apiConfigured ? "outline" : "default"}
            nativeButton={false}
            render={<a href={link} target="_blank" rel="noopener noreferrer" />}
          >
            <MessageCircle />
            {t.openWhatsApp}
          </Button>
        ) : (
          <Button type="button" variant={apiConfigured ? "outline" : "default"} disabled>
            <MessageCircle />
            {t.openWhatsApp}
          </Button>
        )}
        <Button type="button" variant="outline" disabled={!ready} onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? t.copied : t.copy}
        </Button>
      </div>
      {(!link || !apiConfigured) && (
        <p className="text-xs text-muted-foreground">{link ? t.apiNotConnected : t.noPhone}</p>
      )}
    </div>
  );
}
