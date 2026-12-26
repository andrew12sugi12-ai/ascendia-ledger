import { FileSpreadsheet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getDict } from "@/lib/i18n/server";
import { cn } from "@/lib/utils";

/**
 * Downloads a report as Excel. A plain link: the address answers with the file,
 * so no script is needed.
 */
export async function ExcelButton({
  href,
  label,
  variant = "outline",
  className,
}: {
  href: string;
  label?: string;
  variant?: "outline" | "default" | "ghost";
  className?: string;
}) {
  const { downloadExcel } = (await getDict()).reports;
  return (
    <a href={href} className={cn(buttonVariants({ variant }), "no-print", className)}>
      <FileSpreadsheet /> {label ?? downloadExcel}
    </a>
  );
}
