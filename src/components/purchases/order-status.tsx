import { Badge } from "@/components/ui/badge";
import type { Dict } from "@/lib/i18n/dictionaries";
import type { OrderStatus } from "@/lib/purchase-order";

const LOOK = {
  waiting: "secondary",
  partly: "secondary",
  arrived: "default",
  closed: "outline",
  cancelled: "outline",
} as const;

export function PurchaseOrderStatus({
  status,
  late,
  atPort,
  dict,
}: {
  status: OrderStatus;
  late: boolean;
  atPort: boolean;
  dict: Dict;
}) {
  return (
    <Badge variant={late ? "destructive" : LOOK[status]}>
      {atPort ? dict.po.atPort : dict.po[status]}
      {late && `, ${dict.po.late}`}
    </Badge>
  );
}
