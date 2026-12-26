import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { buildCustomerLedgerWorkbook } from "@/server/services/excel-export.service";

export const runtime = "nodejs";

const COMPANY = "PT Ascendia Agni Perkasa";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // The Kartu Piutang is internal AR data — admin and bookkeeper only.
  const session = await auth();
  const role = session?.user?.role;
  if (!session || (role !== "ADMIN" && role !== "BOOKKEEPER")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const result = await buildCustomerLedgerWorkbook(id, COMPANY);
  if (!result) return NextResponse.json({ error: "not found" }, { status: 404 });

  const safeName = result.customerName.replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "") || "Pelanggan";
  const filename = `Kartu_Piutang_${safeName}.xlsx`;

  return new NextResponse(new Uint8Array(result.buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
