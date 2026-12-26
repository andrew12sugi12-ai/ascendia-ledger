import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  buildMonthlyWorkbook,
  buildSingleReport,
  type SingleReport,
} from "@/server/services/excel-export.service";
import { reportRange } from "@/lib/report-dates";

export const runtime = "nodejs";

const COMPANY = "PT Ascendia Agni Perkasa";
const SINGLE: SingleReport[] = ["income", "balance", "cashflow", "performance"];

export async function GET(req: NextRequest) {
  // Defence in depth — middleware already gates /api, but never serve data unauthenticated.
  const session = await auth();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") ?? "combined";
  const { startDate: start, endDate: end } = reportRange(
    sp.get("start") ?? undefined,
    sp.get("end") ?? undefined
  );
  const monthTag = end.toLocaleDateString("id-ID", { month: "short", year: "numeric" }).replace(/\s/g, "_");

  let buffer: Buffer;
  let filename: string;

  if (type === "combined") {
    buffer = await buildMonthlyWorkbook(start, end, COMPANY);
    filename = `Laporan_Bulanan_${monthTag}.xlsx`;
  } else if ((SINGLE as string[]).includes(type)) {
    buffer = await buildSingleReport(type as SingleReport, COMPANY, start, end);
    const names: Record<SingleReport, string> = {
      income: "Laba_Rugi",
      balance: "Neraca",
      cashflow: "Arus_Kas",
      performance: "Kinerja",
    };
    filename = `${names[type as SingleReport]}_${monthTag}.xlsx`;
  } else {
    return NextResponse.json({ error: "invalid type" }, { status: 400 });
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
