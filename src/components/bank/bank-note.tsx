"use client";

import Link from "next/link";
import { useI18n } from "@/components/i18n-provider";
import type { BankPrefill } from "@/server/services/bank.service";

/** Which line of the bank statement a form was filled in from. */
export function BankNote({ line }: { line: BankPrefill }) {
  const t = useI18n().dict.bank;
  return (
    <p className="rounded-md border bg-muted/30 px-4 py-3 text-sm wrap-anywhere">
      <span className="text-muted-foreground">{t.fromLine}</span> {line.description}{" "}
      <Link href={line.back} className="whitespace-nowrap underline underline-offset-2">
        {t.back}
      </Link>
    </p>
  );
}
