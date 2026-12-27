import { Badge } from "@/components/ui/badge";
import { formatIDR } from "@/lib/currency";
import type { Dict } from "@/lib/i18n/dictionaries";
import { fill } from "@/lib/i18n/fill";
import type { OpenDocument } from "@/server/services/balances.service";

/** Whether an invoice or a supplier's bill is paid, and how late it is if not. */
export function OpenStatus({
  open,
  total,
  dict,
}: {
  /** Null once nothing is left to pay. */
  open: OpenDocument | null;
  total: number;
  dict: Dict;
}) {
  const t = dict.list;
  if (!open) {
    return (
      <Badge variant="outline" className="border-success/40 text-success">
        {t.paid}
      </Badge>
    );
  }
  return (
    // Plain text flow, so that it follows the side its column is aligned to.
    <span className="inline-block whitespace-normal">
      <Badge variant={open.daysLate > 0 ? "destructive" : "secondary"}>
        {open.daysLate > 0 ? fill(t.daysLate, { n: open.daysLate }) : t.unpaid}
      </Badge>{" "}
      {open.open < total - 0.005 && (
        <span className="text-xs whitespace-nowrap text-muted-foreground tabular-nums">
          {fill(t.stillOpen, { amount: formatIDR(open.open) })}
        </span>
      )}
    </span>
  );
}
