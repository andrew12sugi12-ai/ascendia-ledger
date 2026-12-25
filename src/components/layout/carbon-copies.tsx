"use client";

import { useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Wraps a printable document that can be produced as carbon copies (rangkap).
 *
 * - "Cetak" prints a single clean copy (what you'd Save-as-PDF to send online).
 * - "Cetak Rangkap (N)" prints every labeled copy, one per A4 page.
 *
 * The page passes the copies as children (one <DocumentCopy> each, the body
 * re-rendered per copy). We only toggle a class — the CSS in globals.css does
 * the showing/hiding and the page breaks, so printing stays reliable.
 */
export function CarbonCopies({
  copyCount,
  cetakLabel,
  cetakRangkapLabel,
  paper = "form",
  children,
}: {
  copyCount: number;
  cetakLabel: string;
  cetakRangkapLabel: string;
  /** "form" prints on 9.5in x 5.5in continuous paper (the default — only the
   *  continuous-form documents use this component). */
  paper?: "a4" | "form";
  children: ReactNode;
}) {
  const [mode, setMode] = useState<"single" | "rangkap">("rangkap");

  function print(next: "single" | "rangkap") {
    // Apply the mode class synchronously so the print dialog sees the right
    // layout immediately.
    flushSync(() => setMode(next));
    window.print();
  }

  const rootClass =
    (mode === "single" ? "carbon-single" : "carbon-rangkap") +
    (paper === "form" ? " carbon-form" : "");

  return (
    <div className={rootClass}>
      <div className="no-print mb-4 flex flex-wrap justify-end gap-2 print:hidden">
        <Button type="button" variant="outline" onClick={() => print("single")}>
          <Printer className="mr-2 size-4" />
          {cetakLabel}
        </Button>
        {copyCount > 1 && (
          <Button type="button" onClick={() => print("rangkap")}>
            <Printer className="mr-2 size-4" />
            {cetakRangkapLabel} ({copyCount})
          </Button>
        )}
      </div>
      <div className="space-y-10 print:space-y-0">{children}</div>
    </div>
  );
}
