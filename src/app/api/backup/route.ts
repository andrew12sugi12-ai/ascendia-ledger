import { Readable } from "stream";
import { auth } from "@/auth";
import { buildBackup } from "@/server/services/backup.service";

export const runtime = "nodejs";

export async function GET() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") return new Response("Forbidden", { status: 403 });
  const { fileName, stream } = await buildBackup(session.user.id);
  const body = Readable.toWeb(new Readable().wrap(stream)) as ReadableStream<Uint8Array>;
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
