"use client";

import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { useI18n } from "@/components/i18n-provider";
import { LanguageToggle } from "@/components/layout/language-toggle";
import { MobileNav } from "@/components/layout/mobile-nav";
import { activeLink, useNavSections } from "@/components/layout/nav-config";
import { GlobalSearch } from "@/components/layout/search";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import type { Role } from "@/generated/prisma";

function initials(name: string) {
  const [first, second] = name.trim().split(/\s+/);
  return `${first?.[0] ?? "?"}${second?.[0] ?? ""}`.toUpperCase();
}

export function Header({ name, role }: { name: string; role: Role | undefined }) {
  const { dict } = useI18n();
  // Which part of the app this is, for the pages that are too deep for the menu.
  const own = useNavSections(role);
  const warehouse = useNavSections("WAREHOUSE");
  // An admin's menu has no warehouse links, but the dashboard leads there.
  const page = activeLink([...own, ...warehouse], usePathname());

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-background px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-2">
        <MobileNav role={role} />
        <p className="truncate text-sm font-medium text-muted-foreground">
          {page?.label ?? dict.common.appTitle}
        </p>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-3">
        <GlobalSearch role={role} />
        <LanguageToggle />
        <ThemeToggle />
        <div className="hidden h-5 w-px bg-border sm:block" />
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-xs font-medium text-primary">
            {initials(name)}
          </div>
          <div className="hidden text-right text-sm leading-tight sm:block">
            <p className="font-medium">{name}</p>
            <p className="text-xs text-muted-foreground">{role && dict.roles[role]}</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => signOut({ callbackUrl: "/login" })}
          aria-label={dict.common.signOut}
        >
          <LogOut />
        </Button>
      </div>
    </header>
  );
}
