import { cn } from "@/lib/utils";

/** Simple shimmer placeholder used by loading states. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}
