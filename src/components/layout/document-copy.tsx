import type { ReactNode } from "react";

/**
 * One copy ("lembar") of a printable business document. The document body is
 * passed as children and re-rendered once per copy by the page; this wrapper
 * adds the Indonesian carbon-copy label (e.g. "LEMBAR 1/3 · UNTUK PELANGGAN
 * (ASLI)") at the top-right. The label is hidden on screen and on a single-copy
 * print (see `.carbon-single` in globals.css), and each copy prints on its own
 * A4 page in rangkap mode.
 */
export function DocumentCopy({
  index,
  label,
  children,
}: {
  index: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <section className="doc-copy" data-index={index}>
      <div className="doc-copy-badge mb-2 flex justify-end">
        <span className="rounded border border-foreground/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-foreground">
          {label}
        </span>
      </div>
      {children}
    </section>
  );
}
