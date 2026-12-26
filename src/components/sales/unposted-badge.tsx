import { Badge } from "@/components/ui/badge";
import type { SaleStatus } from "@/generated/prisma";
import type { Dict } from "@/lib/i18n/dictionaries";

// Marks an order that is not a sale yet (waiting) or never became one
// (rejected), so its amount is not mistaken for money owed. Approved sales are
// the normal case and carry no badge.
export function UnpostedBadge({ status, dict }: { status: SaleStatus; dict: Dict }) {
  if (status === "PENDING") return <Badge variant="secondary">{dict.salesman.pending}</Badge>;
  if (status === "REJECTED") return <Badge variant="destructive">{dict.salesman.rejected}</Badge>;
  return null;
}
