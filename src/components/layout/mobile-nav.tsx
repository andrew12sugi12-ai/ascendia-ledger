"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/layout/brand-logo";
import { NavSections } from "@/components/layout/sidebar";
import { useNavSections } from "@/components/layout/nav-config";
import { useI18n } from "@/components/i18n-provider";
import type { Role } from "@/generated/prisma";

/**
 * Hamburger + slide-over drawer shown only on small screens (md:hidden). Reuses
 * the same role-aware nav as the desktop sidebar so every role can navigate on a
 * phone. The drawer closes when a link is tapped or the route otherwise changes.
 */
export function MobileNav({ role }: { role: Role | undefined }) {
  const pathname = usePathname();
  const sections = useNavSections(role);
  const { dict } = useI18n();
  // The page the drawer was opened on: any other page closes it, back and
  // forward included.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const setOpen = (open: boolean) => setOpenOn(open ? pathname : null);

  return (
    <DialogPrimitive.Root open={openOn === pathname} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label={dict.common.menu} />
        }
        className="md:hidden"
      >
        <Menu className="size-5" />
      </DialogPrimitive.Trigger>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/30 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 md:hidden" />
        <DialogPrimitive.Popup className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85%] flex-col border-r bg-background shadow-xl duration-150 outline-none data-open:animate-in data-open:slide-in-from-left data-closed:animate-out data-closed:slide-out-to-left md:hidden">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div className="flex items-center gap-2.5">
              <BrandLogo className="size-9 shrink-0 text-foreground" />
              <div className="leading-tight">
                <DialogPrimitive.Title className="text-sm font-semibold tracking-tight">
                  Ascendia Agni Perkasa
                </DialogPrimitive.Title>
                <p className="text-xs text-muted-foreground">Ledger</p>
              </div>
            </div>
            <DialogPrimitive.Close
              render={<Button variant="ghost" size="icon-sm" aria-label={dict.common.close} />}
            >
              <X className="size-5" />
            </DialogPrimitive.Close>
          </div>
          <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
            <NavSections
              sections={sections}
              pathname={pathname}
              onNavigate={() => setOpen(false)}
            />
          </nav>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
