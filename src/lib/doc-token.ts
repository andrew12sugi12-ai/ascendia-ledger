import crypto from "crypto";

// Signed, expiring links for the public PDF document endpoint. A link carries a
// short token so WhatsApp (or anyone the link is shared with) can fetch the PDF
// without a login, but the link cannot be guessed or altered and stops working
// after it expires. This is NOT a replacement for auth on the app — it only
// grants read access to one specific document PDF for a limited time.

export type DocType = "invoice" | "kwitansi" | "suratjalan" | "statement";

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function secret(): string {
  const s =
    process.env.DOC_SIGNING_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET;
  if (!s) throw new Error("No signing secret set (DOC_SIGNING_SECRET/NEXTAUTH_SECRET).");
  return s;
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function sign(type: DocType, id: string, exp: number): string {
  const mac = crypto.createHmac("sha256", secret()).update(`${type}:${id}:${exp}`).digest();
  return b64url(mac);
}

/** Token for a document link: "<exp>.<sig>". */
export function createDocToken(type: DocType, id: string, ttlMs = DEFAULT_TTL_MS): string {
  const exp = Date.now() + ttlMs;
  return `${exp}.${sign(type, id, exp)}`;
}

/** True if the token is valid and not expired for this exact document. */
export function verifyDocToken(type: DocType, id: string, token: string | null | undefined): boolean {
  if (!token) return false;
  const dot = token.indexOf(".");
  if (dot < 0) return false;
  const exp = Number(token.slice(0, dot));
  const sig = token.slice(dot + 1);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expected = sign(type, id, exp);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Absolute https URL to a document PDF, for WhatsApp/email (needs a public base). */
export function docPdfUrl(type: DocType, id: string, ttlMs?: number): string | null {
  const base =
    process.env.APP_BASE_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.AUTH_URL;
  if (!base) return null;
  const token = createDocToken(type, id, ttlMs);
  return `${base.replace(/\/$/, "")}/api/doc/${type}/${id}?t=${token}`;
}
