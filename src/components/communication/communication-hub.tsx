"use client";

import { useState, useEffect, useCallback } from "react";
import {
  Search,
  Copy,
  Check,
  MessageCircle,
  Send,
  Bell,
  FileText,
  Truck,
  MessageSquare,
  Loader2,
  RefreshCw,
  ArrowLeft,
} from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { formatIDR } from "@/lib/currency";
import { waLink } from "@/lib/phone";
import {
  getCustomerDocumentsAction,
  getConversationAction,
  sendWhatsAppMessageAction,
} from "@/server/actions/communication.actions";

type ConvoMsg = {
  id: string;
  direction: "INBOUND" | "OUTBOUND";
  status: string;
  body: string;
  createdAt: string | Date;
};

type Cust = {
  id: string;
  name: string;
  phone: string | null;
  receivable: number;
  pastDue: number;
  dueSoon: number;
  daysOverdue: number;
  oldestDue: string | null;
  nearestDue: string | null;
};
type Doc = {
  saleId: string;
  invoiceNo: string;
  date: string; // preformatted id-ID
  dueDate: string | null; // preformatted id-ID
  amount: number;
  isCredit: boolean;
  deliveryNo: string | null;
};
type Tab = "reminder" | "invoice" | "suratJalan" | "free";

export function CommunicationHub({
  customers,
  company,
  apiConfigured,
  initialCustomerId = null,
  canSend = true,
}: {
  customers: Cust[];
  company: string;
  apiConfigured: boolean;
  initialCustomerId?: string | null;
  canSend?: boolean;
}) {
  const { dict } = useI18n();
  const t = dict.communication;

  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [docs, setDocs] = useState<Doc[] | null>(null);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [tab, setTab] = useState<Tab>("reminder");
  const [docId, setDocId] = useState<string>("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [convo, setConvo] = useState<ConvoMsg[]>([]);
  const [loadingConvo, setLoadingConvo] = useState(false);

  const selected = customers.find((c) => c.id === selectedId) ?? null;

  const loadConvo = useCallback(async (id: string, opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) setLoadingConvo(true);
    const res = await getConversationAction(id);
    setConvo(res.ok ? (res.messages as ConvoMsg[]) : []);
    if (!opts?.quiet) setLoadingConvo(false);
  }, []);

  const filtered = customers
    .filter((c) => c.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.pastDue - a.pastDue || a.name.localeCompare(b.name));

  function fill(template: string, extra: Record<string, string> = {}) {
    const base: Record<string, string> = {
      "{name}": selected?.name ?? "",
      "{amount}": formatIDR(selected?.pastDue || selected?.receivable || 0),
      "{total}": formatIDR(selected?.receivable ?? 0),
      "{payNow}": formatIDR((selected?.pastDue ?? 0) + (selected?.dueSoon ?? 0)),
      "{days}": String(selected?.daysOverdue ?? 0),
      "{due}": selected?.oldestDue ?? "-",
      "{nearestDue}": selected?.nearestDue ?? "-",
      "{company}": company,
      ...extra,
    };
    let out = template;
    for (const [k, v] of Object.entries(base)) out = out.split(k).join(v);
    return out;
  }

  function genMessage(nextTab: Tab, nextDocId: string, dlist: Doc[] | null) {
    if (!selected) return "";
    if (nextTab === "free") return "";
    if (nextTab === "reminder") {
      const payNow = (selected.pastDue || 0) + (selected.dueSoon || 0);
      return fill(payNow > 0 ? t.reminderTemplate : t.reminderNoDue);
    }
    const doc = (dlist ?? []).find((d) => d.saleId === nextDocId);
    if (!doc) return "";
    if (nextTab === "invoice")
      return fill(t.invoiceTemplate, {
        "{inv}": doc.invoiceNo,
        "{date}": doc.date,
        "{due}": doc.dueDate ?? "-",
        "{amount}": formatIDR(doc.amount),
      });
    // suratJalan
    return fill(t.suratJalanTemplate, {
      "{sj}": doc.deliveryNo ?? "-",
      "{inv}": doc.invoiceNo,
      "{date}": doc.date,
    });
  }

  const selectCustomer = useCallback(
    async (id: string) => {
      setSelectedId(id);
      setTab("reminder");
      setDocId("");
      setDocs(null);
      setMessage("");
      setConvo([]);
      void loadConvo(id);
      setLoadingDocs(true);
      const res = await getCustomerDocumentsAction(id);
      const list = res.ok
        ? res.docs.map((d) => ({
            ...d,
            date: new Date(d.date).toLocaleDateString("id-ID"),
            dueDate: d.dueDate ? new Date(d.dueDate).toLocaleDateString("id-ID") : null,
          }))
        : [];
      setDocs(list);
      setLoadingDocs(false);
      // Build the default reminder now that we have the customer.
      setMessage(genMessageFor(id, "reminder", "", list));
    },
    // genMessageFor/loadConvo are stable enough for this handler.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadConvo]
  );

  // Deep link from the customers list (?customer=<id>) pre-selects that toko.
  useEffect(() => {
    if (initialCustomerId && customers.some((c) => c.id === initialCustomerId)) {
      void selectCustomer(initialCustomerId);
    }
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live conversation: once a customer is open and the API is connected, quietly
  // re-poll the thread so inbound replies and delivery/read updates appear on
  // their own. Pauses while the tab is hidden; the spinner only shows on manual
  // refresh, never on these background polls.
  useEffect(() => {
    if (!selectedId || !apiConfigured) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void loadConvo(selectedId, { quiet: true });
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [selectedId, apiConfigured, loadConvo]);

  // Variant of genMessage that resolves the customer by id (used right after
  // selecting, before `selected` has re-derived).
  function genMessageFor(id: string, nextTab: Tab, nextDocId: string, dlist: Doc[] | null) {
    const c = customers.find((x) => x.id === id);
    if (!c) return "";
    if (nextTab === "free") return "";
    const base: Record<string, string> = {
      "{name}": c.name,
      "{amount}": formatIDR(c.pastDue || c.receivable || 0),
      "{total}": formatIDR(c.receivable || 0),
      "{payNow}": formatIDR((c.pastDue || 0) + (c.dueSoon || 0)),
      "{days}": String(c.daysOverdue),
      "{due}": c.oldestDue ?? "-",
      "{nearestDue}": c.nearestDue ?? "-",
      "{company}": company,
    };
    const apply = (tpl: string, extra: Record<string, string> = {}) => {
      let out = tpl;
      for (const [k, v] of Object.entries({ ...base, ...extra })) out = out.split(k).join(v);
      return out;
    };
    if (nextTab === "reminder") {
      const payNow = (c.pastDue || 0) + (c.dueSoon || 0);
      return apply(payNow > 0 ? t.reminderTemplate : t.reminderNoDue);
    }
    const doc = (dlist ?? []).find((d) => d.saleId === nextDocId);
    if (!doc) return "";
    if (nextTab === "invoice")
      return apply(t.invoiceTemplate, {
        "{inv}": doc.invoiceNo,
        "{date}": doc.date,
        "{due}": doc.dueDate ?? "-",
        "{amount}": formatIDR(doc.amount),
      });
    return apply(t.suratJalanTemplate, {
      "{sj}": doc.deliveryNo ?? "-",
      "{inv}": doc.invoiceNo,
      "{date}": doc.date,
    });
  }

  function pickTab(nextTab: Tab) {
    setTab(nextTab);
    setDocId("");
    setMessage(genMessage(nextTab, "", docs));
  }
  function pickDoc(id: string) {
    setDocId(id);
    setMessage(genMessage(tab, id, docs));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      toast.success(t.copied);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(dict.common.somethingWentWrong);
    }
  }

  async function sendDirect() {
    if (!selected) return;
    setSending(true);
    const res = await sendWhatsAppMessageAction({
      customerId: selected.id,
      message,
      kind: tab,
      docId: docId || undefined,
    });
    setSending(false);
    if (res.ok) {
      toast.success(t.sent);
      void loadConvo(selected.id);
    } else if (res.reason === "no_phone") toast.error(t.noPhone);
    else if (res.reason === "not_configured") toast.error(t.apiNotConnected);
    else toast.error(t.sendFailed);
  }

  const waHref = selected ? waLink(selected.phone, message) : null;
  const invoiceDocs = (docs ?? []).filter((d) => d.isCredit);
  const sjDocs = (docs ?? []).filter((d) => d.deliveryNo);
  const docList = tab === "suratJalan" ? sjDocs : invoiceDocs;

  const tabs: { key: Tab; label: string; icon: typeof Bell }[] = [
    { key: "reminder", label: t.tabReminder, icon: Bell },
    { key: "invoice", label: t.tabInvoice, icon: FileText },
    { key: "suratJalan", label: t.tabSuratJalan, icon: Truck },
    { key: "free", label: t.tabFree, icon: MessageSquare },
  ];

  return (
    <div className="grid overflow-hidden rounded-xl border bg-card md:grid-cols-[minmax(200px,260px)_1fr]">
      {/* Customer list — hidden on phones once a customer is open */}
      <div className={cn("border-r", selected && "hidden md:block")}>
        <div className="border-b p-2.5">
          <div className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5">
            <Search className="size-4 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
        </div>
        <div className="max-h-[520px] overflow-y-auto">
          {filtered.map((c) => {
            const active = c.id === selectedId;
            return (
              <button
                key={c.id}
                onClick={() => selectCustomer(c.id)}
                className={`block w-full border-l-2 px-3 py-2 text-left transition-colors ${
                  active
                    ? "border-l-primary bg-muted"
                    : "border-l-transparent hover:bg-muted/50"
                }`}
              >
                <div className="truncate text-sm font-medium">{c.name}</div>
                {c.pastDue > 0 ? (
                  <div className="text-xs text-red-600 dark:text-red-400">
                    {t.due} {formatIDR(c.pastDue)}
                  </div>
                ) : c.receivable > 0 ? (
                  <div className="text-xs text-muted-foreground">
                    {t.outstanding} {formatIDR(c.receivable)}
                  </div>
                ) : (
                  <div className="text-xs text-muted-foreground">{t.paid}</div>
                )}
              </button>
            );
          })}
          {filtered.length === 0 && (
            <div className="p-4 text-center text-sm text-muted-foreground">{t.noCustomers}</div>
          )}
        </div>
      </div>

      {/* Detail / composer — hidden on phones until a customer is picked */}
      <div className={cn("min-h-[360px] p-4", !selected && "hidden md:block")}>
        {!selected ? (
          <div className="flex h-full min-h-[320px] items-center justify-center text-center text-sm text-muted-foreground">
            {t.selectPrompt}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Back to list — phones only */}
            <button
              onClick={() => {
                setSelectedId(null);
                setConvo([]);
                setDocs(null);
                setMessage("");
              }}
              className="-mt-1 -ml-1 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground md:hidden"
            >
              <ArrowLeft className="size-4" />
              {dict.common.back}
            </button>
            <div className="flex items-start gap-3">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-sm font-medium text-primary">
                {selected.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1">
                <div className="font-medium">{selected.name}</div>
                <div className="text-sm text-muted-foreground">
                  {selected.phone ? (
                    <>
                      <MessageCircle className="mr-1 inline size-3.5 align-[-2px]" />
                      {selected.phone}
                    </>
                  ) : (
                    t.noPhone
                  )}
                </div>
              </div>
              {selected.pastDue > 0 && (
                <div className="text-right">
                  <div className="text-xs text-muted-foreground">{t.due}</div>
                  <div className="font-medium tabular-nums text-red-600 dark:text-red-400">
                    {formatIDR(selected.pastDue)}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {selected.daysOverdue} {t.days}
                  </div>
                </div>
              )}
            </div>

            {/* Conversation thread */}
            <div className="rounded-lg border">
              <div className="flex items-center justify-between border-b px-3 py-1.5">
                <span className="text-xs font-medium text-muted-foreground">{t.conversation}</span>
                <button
                  onClick={() => selected && loadConvo(selected.id)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label={t.refresh}
                  title={t.refresh}
                >
                  <RefreshCw className={`size-3.5 ${loadingConvo ? "animate-spin" : ""}`} />
                </button>
              </div>
              <div className="max-h-56 space-y-2 overflow-y-auto p-3">
                {convo.length === 0 && !loadingConvo && (
                  <p className="py-4 text-center text-xs text-muted-foreground">{t.noMessages}</p>
                )}
                {convo.map((m) => {
                  const out = m.direction === "OUTBOUND";
                  return (
                    <div key={m.id} className={`flex ${out ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[78%] rounded-lg px-3 py-1.5 text-sm ${
                          out ? "bg-primary/10 text-foreground" : "bg-muted"
                        }`}
                      >
                        <div className="whitespace-pre-wrap break-words">{m.body}</div>
                        <div className="mt-0.5 text-right text-[10px] text-muted-foreground">
                          {new Date(m.createdAt).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                          {out && m.status === "FAILED" ? ` · ${t.failed}` : ""}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Composer + send controls — accounting roles only; salesmen view only */}
            {canSend && (
              <>
            {/* Message-type tabs */}
            <div className="flex flex-wrap gap-2">
              {tabs.map((tb) => {
                const Icon = tb.icon;
                const on = tab === tb.key;
                return (
                  <button
                    key={tb.key}
                    onClick={() => pickTab(tb.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition-colors ${
                      on
                        ? "border-primary bg-primary/10 text-primary"
                        : "hover:bg-muted"
                    }`}
                  >
                    <Icon className="size-4" />
                    {tb.label}
                  </button>
                );
              })}
            </div>

            {/* Document picker for invoice / surat jalan */}
            {(tab === "invoice" || tab === "suratJalan") && (
              <div>
                {loadingDocs ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> {dict.common.loading}
                  </div>
                ) : docList.length === 0 ? (
                  <div className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
                    {t.noDocuments}
                  </div>
                ) : (
                  <select
                    value={docId}
                    onChange={(e) => pickDoc(e.target.value)}
                    className="w-full rounded-lg border bg-background px-3 py-2 text-sm outline-none"
                  >
                    <option value="">{t.pickDocument}</option>
                    {docList.map((d) => (
                      <option key={d.saleId} value={d.saleId}>
                        {tab === "suratJalan" ? `${d.deliveryNo} · ` : ""}
                        {d.invoiceNo} · {d.date} · {formatIDR(d.amount)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {/* Composer */}
            <div>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={5}
                placeholder={t.messagePlaceholder}
                className="w-full resize-y rounded-lg border bg-background p-3 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {apiConfigured && (
                <Button onClick={sendDirect} disabled={!message.trim() || sending}>
                  {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                  {t.sendDirect}
                </Button>
              )}
              {waHref ? (
                <a href={waHref} target="_blank" rel="noopener noreferrer">
                  <Button variant={apiConfigured ? "outline" : "default"} disabled={!message.trim()}>
                    <MessageCircle className="size-4" />
                    {t.openWhatsApp}
                  </Button>
                </a>
              ) : (
                <span className="text-xs text-muted-foreground">{t.noPhone}</span>
              )}
              <Button variant="outline" onClick={copy} disabled={!message.trim()}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {t.copy}
              </Button>
              {!apiConfigured && (
                <span className="ml-auto text-xs text-muted-foreground">{t.apiNotConnected}</span>
              )}
            </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
