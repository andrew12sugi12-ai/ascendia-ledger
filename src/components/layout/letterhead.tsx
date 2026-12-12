import { BrandLogo } from "@/components/layout/brand-logo";
import { BrandWordmark } from "@/components/layout/brand-wordmark";

/**
 * Kop surat (company letterhead) for printable business documents — invoices,
 * surat jalan, etc. Mirrors the official letterhead: the Elevate emblem +
 * wordmark on the left, the legal company name and contact block on the right,
 * closed by a heavy rule. Pass the strings from `dict.reports` so it stays
 * localized and single-sourced.
 */
export function Letterhead({
  companyName,
  address,
  phone,
  email,
  web,
}: {
  companyName: string;
  address: string;
  phone: string;
  email: string;
  web: string;
}) {
  return (
    <div className="flex items-center gap-4 border-b-2 border-foreground pb-3">
      <div className="flex shrink-0 flex-col items-center">
        <BrandLogo className="h-14 w-auto text-foreground" />
        <BrandWordmark className="mt-1.5 h-[10px] w-auto text-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-heading text-xl font-bold uppercase tracking-tight text-foreground">
          {companyName}
        </p>
        <p className="text-xs text-muted-foreground">{address}</p>
        <p className="text-xs text-muted-foreground">
          Telp. {phone} &nbsp;|&nbsp; Email: {email}
        </p>
        <p className="text-xs text-muted-foreground">{web}</p>
      </div>
    </div>
  );
}
