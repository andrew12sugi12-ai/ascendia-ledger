import { BrandLogo } from "@/components/layout/brand-logo";

/**
 * Compact single-line letterhead for the 9.5in x 5.5in continuous-form
 * documents. Much tighter than <Letterhead> (used on the A4 documents): a small
 * emblem, the company name, and the address/contact on one line, closed by a
 * thin rule — so it leaves room on the short form for the document body.
 */
export function LetterheadCompact({
  companyName,
  address,
  phone,
  email,
}: {
  companyName: string;
  address: string;
  phone: string;
  email: string;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-foreground pb-1">
      <BrandLogo className="h-7 w-auto shrink-0 text-foreground" />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="text-sm font-bold uppercase tracking-tight text-foreground">
          {companyName}
        </p>
        <p className="text-[9px] text-muted-foreground">
          {address} · Telp. {phone} · {email}
        </p>
      </div>
    </div>
  );
}
