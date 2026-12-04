import path from "path";
import fs from "fs/promises";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { EXPENSE_REQUESTS_DIR } from "@/lib/uploads";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const { id } = await params;
  const req = await prisma.expenseRequest.findUnique({
    where: { id },
    select: { proofPath: true, proofName: true, proofType: true, createdById: true },
  });
  if (!req?.proofPath) return new Response("Not found", { status: 404 });

  // A salesman or warehouse user may only view their own request's proof;
  // staff (admin/bookkeeper) can view any.
  const role = session.user.role;
  if (
    (role === "SALESMAN" || role === "WAREHOUSE") &&
    req.createdById !== session.user.id
  ) {
    return new Response("Forbidden", { status: 403 });
  }

  const safe = path.basename(req.proofPath);
  const filePath = path.join(EXPENSE_REQUESTS_DIR, safe);
  try {
    const buffer = await fs.readFile(filePath);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": req.proofType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${req.proofName || safe}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
