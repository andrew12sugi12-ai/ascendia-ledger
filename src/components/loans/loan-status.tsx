import { Badge } from "@/components/ui/badge";
import type { LoanStatus } from "@/generated/prisma";
import type { Dict } from "@/lib/i18n/dictionaries";

const VARIANT = {
  ACTIVE: "secondary",
  PAID_OFF: "outline",
  DEFAULTED: "destructive",
  CANCELLED: "destructive",
  WRITTEN_OFF: "destructive",
} as const;

export function LoanStatusBadge({ status, dict }: { status: LoanStatus; dict: Dict }) {
  return <Badge variant={VARIANT[status]}>{dict.loanStatuses[status]}</Badge>;
}
