"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { useNavSections } from "@/components/layout/nav-config";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { Role } from "@/generated/prisma";
import { cn } from "@/lib/utils";
import { searchAction } from "@/server/actions/search.actions";
import type { SearchGroup } from "@/server/services/search.service";

/** One box that finds any customer, invoice, product or page. Ctrl+K or ⌘K opens it. */
export function GlobalSearch({ role }: { role: Role | undefined }) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((now) => !now);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="hidden w-52 justify-start gap-2 font-normal text-muted-foreground lg:flex"
        onClick={() => setOpen(true)}
      >
        <Search />
        {dict.search.button}
        <kbd className="ml-auto font-sans text-xs">Ctrl K</kbd>
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        className="lg:hidden"
        aria-label={dict.search.button}
        onClick={() => setOpen(true)}
      >
        <Search />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="top-4 translate-y-0 gap-0 p-0 sm:top-[12vh] sm:max-w-xl"
        >
          <DialogTitle className="sr-only">{dict.search.button}</DialogTitle>
          <SearchPanel role={role} close={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

type Hit = { key: string; title: string; sub: string; href: string };

// Its own component, so that it starts empty each time it opens.
function SearchPanel({ role, close }: { role: Role | undefined; close: () => void }) {
  const { dict } = useI18n();
  const t = dict.search;
  const router = useRouter();
  const sections = useNavSections(role);
  const [typed, setTyped] = useState("");
  const [answer, setAnswer] = useState<{ q: string; groups: SearchGroup[]; failed: boolean }>();
  const [chosen, setChosen] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const q = typed.trim();
  const enough = q.length >= 2;

  useEffect(() => {
    if (!enough) return;
    let current = true;
    const timer = setTimeout(() => {
      searchAction(q)
        .then((r) => {
          if (current) setAnswer({ q, groups: r.ok ? r.data : [], failed: !r.ok });
        })
        .catch(() => {
          if (current) setAnswer({ q, groups: [], failed: true });
        });
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [q, enough]);

  const pages: Hit[] = enough
    ? sections
        .flatMap((s) => s.links.map((link) => ({ ...link, section: s.label })))
        .filter((l) => l.label.toLowerCase().includes(q.toLowerCase()))
        .slice(0, 5)
        .map((l) => ({ key: l.href, title: l.label, sub: l.section, href: l.href }))
    : [];
  // While a longer word is looked up, what the shorter one found stays in view.
  const groups = [
    ...(enough && answer
      ? answer.groups.map((g) => ({
          label: t.kinds[g.kind],
          hits: g.hits.map((h): Hit => ({ ...h, key: `${g.kind}-${h.id}` })),
        }))
      : []),
    ...(pages.length > 0 ? [{ label: t.pages, hits: pages }] : []),
  ];
  const hits = groups.flatMap((g) => g.hits);
  const marked = Math.min(chosen, Math.max(0, hits.length - 1));
  const busy = enough && answer?.q !== q;

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (hits.length === 0) return;
      const next = (marked + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
      setChosen(next);
      list.current?.querySelector(`#search-${next}`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && hits[marked]) {
      e.preventDefault();
      // Still showing what a shorter word found; Enter would open the wrong one.
      if (busy) return;
      close();
      router.push(hits[marked].href);
    }
  }

  const Icon = busy ? Loader2 : Search;
  return (
    <>
      <div className="flex items-center gap-2.5 border-b px-4">
        <Icon className={cn("size-4 shrink-0 text-muted-foreground", busy && "animate-spin")} />
        <input
          autoFocus
          type="search"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="search-results"
          aria-activedescendant={hits.length > 0 ? `search-${marked}` : undefined}
          aria-label={t.button}
          placeholder={
            role === "WAREHOUSE"
              ? t.placeholderWarehouse
              : role === "SALESMAN"
                ? t.placeholderSalesman
                : t.placeholder
          }
          autoComplete="off"
          // 16 px on phones: an iPhone zooms in on anything smaller.
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setChosen(0);
          }}
          onKeyDown={onKeyDown}
        />
        <Button variant="ghost" size="xs" onClick={close}>
          {dict.common.close}
        </Button>
      </div>
      <div
        ref={list}
        id="search-results"
        role="listbox"
        aria-label={t.button}
        className="max-h-[min(60vh,28rem)] overflow-y-auto p-2"
      >
        {groups.map((group) => (
          <div key={group.label} role="group" aria-label={group.label} className="pb-1">
            <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">
              {group.label}
            </p>
            {group.hits.map((hit) => {
              const index = hits.indexOf(hit);
              return (
                <Link
                  key={hit.key}
                  id={`search-${index}`}
                  role="option"
                  aria-selected={index === marked}
                  tabIndex={-1}
                  href={hit.href}
                  onClick={close}
                  onMouseMove={() => setChosen(index)}
                  className={cn(
                    "block rounded-md px-2 py-2 wrap-anywhere",
                    index === marked && "bg-muted"
                  )}
                >
                  <span className="block font-medium">{hit.title}</span>
                  {hit.sub && <span className="block text-xs text-muted-foreground">{hit.sub}</span>}
                </Link>
              );
            })}
          </div>
        ))}
        {hits.length === 0 && (
          <p className="px-2 py-6 text-center text-muted-foreground">
            {!enough
              ? t.start
              : busy
                ? t.searching
                : answer?.failed
                  ? dict.common.somethingWentWrong
                  : t.nothing}
          </p>
        )}
      </div>
    </>
  );
}
