import { auth } from "@/auth";
import { EXPENSE_REQUESTS_DIR } from "@/lib/uploads";
import { getExpenseRequestProof } from "@/server/services/expense-requests.service";
import { serveUpload } from "@/server/uploads";

export const runtime = "nodejs";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const { id: userId, role } = session.user;

  const claim = await getExpenseRequestProof((await params).id);
  if (!claim?.proofPath) return new Response("Not found", { status: 404 });
  // Salesmen and warehouse staff see the proof of their own claims only.
  if (role !== "ADMIN" && role !== "BOOKKEEPER" && claim.createdById !== userId) {
    return new Response("Forbidden", { status: 403 });
  }
  return serveUpload(EXPENSE_REQUESTS_DIR, {
    path: claim.proofPath,
    name: claim.proofName,
    type: claim.proofType,
  });
}
