import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { PAYMENTS_DIR } from "@/lib/uploads";
import { serveUpload } from "@/server/uploads";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const { role } = session.user;
  if (role !== "ADMIN" && role !== "BOOKKEEPER") return new Response("Forbidden", { status: 403 });

  const payment = await prisma.payment.findUnique({
    where: { id: (await params).id },
    select: { attachmentPath: true, attachmentName: true, attachmentType: true },
  });
  if (!payment?.attachmentPath) return new Response("Not found", { status: 404 });
  return serveUpload(PAYMENTS_DIR, {
    path: payment.attachmentPath,
    name: payment.attachmentName,
    type: payment.attachmentType,
  });
}
