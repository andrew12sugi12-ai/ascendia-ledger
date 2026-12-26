import fs from "fs/promises";
import path from "path";
import { uploadProblem } from "@/lib/upload-rules";
import { UserError } from "@/server/errors";

/** The uploaded file, once it is known to be one we accept. */
export function checkUpload(file: FormDataEntryValue | null): File {
  const upload = file instanceof File ? file : new File([], "");
  const problem = uploadProblem(upload);
  if (problem) throw new UserError(...problem);
  return upload;
}

/** Keep the file on disk, named after the record it belongs to. */
export async function storeUpload(dir: string, id: string, file: File) {
  await fs.mkdir(dir, { recursive: true });
  const stored = `${id}${path.extname(file.name).slice(0, 10)}`;
  await fs.writeFile(path.join(dir, stored), Buffer.from(await file.arrayBuffer()));
  return { path: stored, name: file.name, type: file.type };
}

/** Send a stored file back, to be shown in the browser. */
export async function serveUpload(
  dir: string,
  file: { path: string; name: string | null; type: string | null }
) {
  const stored = path.basename(file.path); // never outside `dir`
  const bytes = await fs.readFile(path.join(dir, stored)).catch(() => null);
  if (!bytes) return new Response("Not found", { status: 404 });
  // Headers only carry plain characters, and file names from phones and Macs
  // often have others in them.
  const name = encodeURIComponent(file.name || stored);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "Content-Disposition": `inline; filename*=UTF-8''${name}`,
      "Cache-Control": "private, no-store",
    },
  });
}
