"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/layout/brand-logo";
import { useNavSections, type NavSection } from "@/components/layout/nav-config";

export function Sidebar({ isAdmin, role }: { isAdmin: boolean; role: string }) {
  const pathname = usePathname();
  const sections = useNavSections({ isAdmin, role });
  return (
    <aside className="hidden w-60 shrink-0 border-r bg-muted/20 md:sticky md:top-0 md:flex md:h-screen md:flex-col">
      <div className="flex items-center gap-2.5 px-4 py-4">
        <BrandLogo className="size-9 shrink-0 text-foreground" />
        <div className="leading-tight">
          <p className="text-sm font-semibold tracking-tight">Ascendia Agni Perkasa</p>
          <p className="text-xs text-muted-foreground">Ledger</p>
        </div>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
        <NavSections sections={sections} pathname={pathname} />
      </nav>
    </aside>
  );
}

// Spinner shown on a nav link the moment it's clicked, while the next page
// loads — immediate feedback so navigation never feels frozen. Must render
// inside <Link> (useLinkStatus reads that link's pending state).
function NavLinkStatus() {
  const { pending } = useLinkStatus();
  return pending ? (
    <Loader2 className="ml-auto size-3.5 shrink-0 animate-spin text-muted-foreground" />
  ) : null;
}

/**
 * Renders the grouped nav links. Shared by the desktop sidebar and the mobile
 * drawer. `onNavigate` lets the drawer close itself when a link is tapped.
 */
export function NavSections({
  sections,
  pathname,
  onNavigate,
}: {
  sections: NavSection[];
  pathname: string;
  onNavigate?: () => void;
}) {
  // Pick the single most-specific matching link, so an index route like
  // /salesman doesn't also light up when you're on /salesman/customers.
  const activeHref = sections
    .flatMap((section) => section.links.map((link) => link.href))
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      {sections.map((section) => (
        <div key={section.label}>
          <p className="mb-1.5 px-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/70">
            {section.label}
          </p>
          <div className="space-y-0.5">
            {section.links.map((link) => {
              const isActive = link.href === activeHref;
              const Icon = link.icon;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={onNavigate}
                  className={cn(
                    "flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors",
                    isActive
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className={cn("size-4 shrink-0", isActive ? "text-primary" : "text-muted-foreground/70")} />
                  <span className="truncate">{link.label}</span>
                  <NavLinkStatus />
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}
