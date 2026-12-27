import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DELIVERIES_DIR } from "@/lib/uploads";
import { serveUpload } from "@/server/uploads";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  if (session.user.role === "SALESMAN") return new Response("Forbidden", { status: 403 });

  const note = await prisma.deliveryNote.findUnique({
    where: { id: (await params).id },
    select: { proofPath: true, proofName: true, proofType: true },
  });
  if (!note?.proofPath) return new Response("Not found", { status: 404 });
  return serveUpload(DELIVERIES_DIR, {
    path: note.proofPath,
    name: note.proofName,
    type: note.proofType,
  });
}
